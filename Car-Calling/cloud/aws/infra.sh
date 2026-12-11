#!/usr/bin/env bash
set -euo pipefail

region=us-east-1
project_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
: "${AWS_ACCOUNT_ID:?Set AWS_ACCOUNT_ID to the approved lab account ID}"
: "${CAR_STACK:?Set CAR_STACK to the dedicated Car Calling stack name}"
[[ $AWS_ACCOUNT_ID =~ ^[0-9]{12}$ && $CAR_STACK =~ ^car-calling-[a-z0-9-]+$ ]]
export AWS_PAGER=''
aws_cli() { aws --region "$region" "$@"; }
fail() { printf '%s\n' "$*" >&2; exit 1; }
resource_id() {
  aws_cli cloudformation describe-stack-resource --stack-name "$CAR_STACK"     --logical-resource-id "$1" --query StackResourceDetail.PhysicalResourceId --output text
}
require_cost_preflight() {
  [[ ${CAR_COST_PREFLIGHT:-} == verified-zero-charge ]] ||
    fail 'Confirm zero-charge eligibility and remaining usage for this deployment before provisioning.'
}

actual_account="$(aws_cli sts get-caller-identity --query Account --output text)"
[[ $actual_account == "$AWS_ACCOUNT_ID" ]] || fail 'The active credentials belong to a different account.'

case "${1:-}" in
  validate)
    aws_cli cloudformation validate-template --template-body "file://$project_dir/stack.yaml"
    ;;
  plan)
    require_cost_preflight
    parameters=${2:?Pass the reviewed stack parameter JSON path}
    aws_cli cloudformation deploy --stack-name "$CAR_STACK" --template-file "$project_dir/stack.yaml"       --parameter-overrides "file://$parameters" --no-execute-changeset --tags Project=CarCalling
    ;;
  apply)
    require_cost_preflight
    change_set=${2:?Pass the reviewed change-set ARN}
    expected_stack="$(aws_cli cloudformation describe-stacks --stack-name "$CAR_STACK"       --query 'Stacks[0].StackId' --output text)"
    actual_stack="$(aws_cli cloudformation describe-change-set --change-set-name "$change_set"       --query StackId --output text)"
    [[ $actual_stack == "$expected_stack" ]] || fail 'The change set belongs to a different stack.'
    status="$(aws_cli cloudformation describe-change-set --change-set-name "$change_set"       --query ExecutionStatus --output text)"
    [[ $status == AVAILABLE ]] || fail 'The change set is not available.'
    change_type="$(aws_cli cloudformation describe-change-set --change-set-name "$change_set"       --query 'Changes[?ResourceChange.LogicalResourceId==`DataVolume` && (ResourceChange.Replacement==`True` || ResourceChange.Replacement==`Conditional` || ResourceChange.Action==`Remove`)] | length(@)' --output text)"
    [[ $change_type == 0 ]] || fail 'Review the data-volume replacement before attempting a migration.'
    stack_state="$(aws_cli cloudformation describe-stacks --stack-name "$CAR_STACK"       --query 'Stacks[0].StackStatus' --output text)"
    case "$stack_state" in
      REVIEW_IN_PROGRESS) waiter=stack-create-complete ;;
      CREATE_COMPLETE|UPDATE_COMPLETE|UPDATE_ROLLBACK_COMPLETE) waiter=stack-update-complete ;;
      *) fail "Unexpected stack state: $stack_state" ;;
    esac
    aws_cli cloudformation execute-change-set --change-set-name "$change_set"
    aws_cli cloudformation wait "$waiter" --stack-name "$CAR_STACK"
    ;;
  inventory)
    instance="$(resource_id AppInstance)"
    disk="$(resource_id DataVolume)"
    vpc="$(resource_id Vpc)"
    bucket="$(resource_id Photos)"
    aws_cli ec2 describe-instances --instance-ids "$instance"       --query 'Reservations[].Instances[].{ID:InstanceId,State:State.Name,Type:InstanceType,AMI:ImageId,AZ:Placement.AvailabilityZone,IPv4:PublicIpAddress,Profile:IamInstanceProfile.Arn,IMDS:MetadataOptions,HttpTokens:MetadataOptions.HttpTokens}'
    aws_cli ec2 describe-instance-status --instance-ids "$instance" --include-all-instances       --query 'InstanceStatuses[].{ID:InstanceId,System:SystemStatus.Status,Instance:InstanceStatus.Status}'
    aws_cli ec2 describe-volumes --volume-ids "$disk"       --query 'Volumes[].{ID:VolumeId,AZ:AvailabilityZone,GiB:Size,State:State,Encrypted:Encrypted,Attachments:Attachments[].InstanceId}'
    aws_cli ec2 describe-snapshots --owner-ids self --filters "Name=volume-id,Values=$disk"       --query 'Snapshots[].{ID:SnapshotId,State:State,Created:StartTime}'
    aws_cli ec2 describe-route-tables --filters "Name=vpc-id,Values=$vpc"       --query 'RouteTables[].{ID:RouteTableId,Subnets:Associations[].SubnetId,Routes:Routes}'
    aws_cli ec2 describe-security-groups --group-ids "$(resource_id AppSecurityGroup)"       --query 'SecurityGroups[].{ID:GroupId,Ingress:IpPermissions}'
    aws_cli s3api get-bucket-versioning --bucket "$bucket"
    aws_cli s3api get-public-access-block --bucket "$bucket"
    aws_cli s3api list-object-versions --bucket "$bucket" --prefix listing-photos/ --max-items 10       --query 'Versions[].{Key:Key,VersionId:VersionId,Latest:IsLatest,Bytes:Size}'
    ;;
  stop)
    instance="$(resource_id AppInstance)"
    state="$(aws_cli ec2 describe-instances --instance-ids "$instance"       --query 'Reservations[0].Instances[0].State.Name' --output text)"
    case "$state" in
      pending|running) aws_cli ec2 stop-instances --instance-ids "$instance" ;;
      stopping|stopped) ;;
      *) fail "Unexpected instance state: $state" ;;
    esac
    aws_cli ec2 wait instance-stopped --instance-ids "$instance"
    printf 'Verified stopped: %s\n' "$instance"
    ;;
  *)
    fail "Usage: $0 {validate|plan parameters.json|apply change-set-arn|inventory|stop}"
    ;;
esac
