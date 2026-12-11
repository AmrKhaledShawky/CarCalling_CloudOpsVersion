# Deploy Car Calling in the AWS Academy Learner Lab

**Region:** `us-east-1`. **Status:** Configuration and local checks are available. AWS deployment and T1–T8 evidence must come from an authorized lab session.

## 1. Account and cost preflight

Sign in to the authorized AWS Academy Learner Lab. Verify the session expiry, remaining credit, which allowances apply and remaining usage. Credit is different from a zero-charge allowance. Review existing EC2, VPC, disk, snapshot and bucket resources before provisioning. A CloudFormation change set cannot estimate remaining allowances. Keep provisioning paused if the cost cannot be verified as zero or if the lab forbids the operation. Record restrictions and obtain an instructor-approved alternative where the brief requires one.

| Cost driver, US East (N. Virginia) | Illustrative on-demand unit price | What to verify |
| --- | ---: | --- |
| Linux t3.micro, standard CPU credit mode | $0.0104 per hour | Eligible instance family, remaining hours and the size needed to build and run all three containers. |
| Public IPv4 | $0.005 per hour | Applicable remaining allowance and demo duration. The template uses a temporary public IPv4, with no Elastic IP or NAT. |
| gp3 root and data disks | $0.08 per GB-month | Confirm both requested sizes together. Disks can continue to cost money when EC2 stops. |
| Standard EBS snapshot storage | $0.05 per GB-month | Confirm current usage, incremental size and temporary restored disk allowance. |
| S3 Standard | $0.023 per GB-month for the first pricing tier | Add request charges, prior versions and applicable transfer. Track these separately. |

These are sample rates, not an eligibility determination. As an example, one hour on the instance and IPv4 above is $0.0154 before storage, requests or transfer. Price references are [EC2](https://aws.amazon.com/ec2/pricing/on-demand/), [public IPv4](https://aws.amazon.com/vpc/pricing/), [EBS](https://aws.amazon.com/ebs/pricing/) and [S3](https://aws.amazon.com/s3/pricing/). Check current prices and the lab dashboard before any deployment. A fully reviewed plan with zero verified incremental charges is the only plan authorized for this project.

Use short-lived credentials through your approved AWS CLI profile or the Learner Lab terminal. Keep credentials and private SSH keys outside Git, chat, evidence and the EC2 container configuration. The application uses the EC2 `LabInstanceProfile` through IMDSv2.

## 2. Network, compute, storage and identity

```mermaid
flowchart LR
    U[Approved demo viewer] -->|TCP 80 or SSH tunnel| IGW[Internet Gateway]
    subgraph VPC[Custom VPC 10.42.0.0/16]
        subgraph PUB[Public subnet 10.42.1.0/24]
            subgraph EC2[Linux EC2 and restricted security group]
                F[Nginx and React] -->|Compose app network| A[Express API]
                A -->|Internal Compose database network| M[(MongoDB)]
                M -->|Mounted filesystem| E[Encrypted gp3 EBS]
                L[LabInstanceProfile] -->|IMDSv2| A
            end
        end
        P[Private subnet 10.42.2.0/24 with local route only]
    end
    IGW --> F
    A -->|TLS through regional endpoint| S[(Private versioned S3)]
```

This diagram describes the template. Replace it with the deployed resource diagram after collecting actual configuration evidence. The instance and both subnets share an AZ so the EBS data disk can attach to the instance. Only the web and SSH ports are reachable from their approved IPv4 addresses. Neither database nor API container ports are published. The private subnet has no Internet Gateway route and hosts no resources in this design.

| Identity | Allowed operations for the project | Boundary or denial evidence |
| --- | --- | --- |
| Lab operator | Read inventory and invoke authorized stack, EC2, EBS and S3 operations during the test window. | Confirm the current account before changing any resource. Use documented lab restrictions for operations the role cannot perform. |
| EC2 workload | Get, put and clean up uploaded objects under the stack bucket's `listing-photos/` prefix. | Use the preconfigured LabInstanceProfile. [Example target policy](../cloud/aws/workload-policy.example.json) is for comparison and is not applied by the template. Record the actual permitted policy, one allowed S3 operation and one instructor-approved, read-only denial. |
| Browser or anonymous caller | Retrieve public listing images through the application's gateway. | Direct S3 access is private and rejected without credentials. The application only serves a photo if a car record references its key. |

The API uploads supported raster images as encrypted objects and stores the object key and gateway URL in MongoDB. The browser never receives the workload credentials or a public bucket URL. Existing embedded images still render. The bucket retains old object versions and possibly unreferenced photos, so review and remove approved disposable objects and versions at teardown. MongoDB needs a mounted block filesystem for database writes and recovery. S3 is used for listing images and version history.

## 3. Review and deploy the infrastructure

The AWS CLI v2 and CloudFormation permissions are required for this path. Use commands from `Car-Calling/`. Copy `cloud/aws/stack-parameters.example.json` outside the checkout and fill in the lab-approved AZ, Amazon Linux 2023 x86_64 AMI, instance type, root/data capacities, existing key pair and exact SSH/demo IPv4 `/32` sources. Verify the selected AMI uses the standard Amazon Linux root device and the proposed disk size is at least the AMI snapshot size. Review the template and change set before executing. The template does not create IAM users, roles, access keys, a NAT Gateway, load balancer, or Elastic IP.

```sh
export AWS_ACCOUNT_ID='<authorized-lab-account-id>'
export CAR_STACK='car-calling-demo'
cloud/aws/infra.sh validate

# Only after the zero-charge review and approved test window have been recorded.
export CAR_COST_PREFLIGHT=verified-zero-charge
cloud/aws/infra.sh plan /secure/path/car-calling-parameters.json
aws cloudformation describe-change-set --region us-east-1 --change-set-name '<change-set-arn>'
cloud/aws/infra.sh apply '<reviewed-change-set-arn>'
cloud/aws/infra.sh inventory
```

The inventory checks EC2 instances, status, security groups, route tables, EBS volumes and snapshots, and S3 versioning/access settings. The CLI can capture structured, repeatable output. Its actions still depend on IAM and lab permissions, and it cannot replace the lab dashboard's credit and session information. If CloudFormation or any resource operation is denied, preserve the sanitized error. Use only an approved lab procedure with the same resource boundaries or obtain instructor approval for a substitute.

## 4. Deploy the app on EC2

Use `cloud/aws/infra.sh inventory` to get the current public IPv4. Connect over SSH from the approved IP using the existing lab SSH key. On the instance, wait for cloud-init and verify Docker, Compose, the encrypted mount and the expected device UUID. User data installs Docker and the checksum-verified Compose plugin and configures Docker to wait for the EBS mount. The Compose AWS override disables automatic creation of bind-mount source paths.

```sh
sudo cloud-init status --wait
sudo docker compose version
findmnt --mountpoint /srv/car-calling-data
git clone https://github.com/AmrKhaledShawky/CarCalling_CloudOpsVersion.git
cd CarCalling_CloudOpsVersion/Car-Calling
git checkout --detach '<verified-release-sha>'
sudo install -m 0600 cloud/aws/app.env.example /etc/car-calling/app.env
sudoedit /etc/car-calling/app.env
sudo cloud/aws/deploy.sh '<verified-release-sha>'
```

Set the private bucket name and application origin in the environment file. Generate each of the four secrets independently with `openssl rand -hex 32` and enter them into the file. The app database password must be URI-safe hexadecimal. If the checkout is owned by the SSH user and system Git rejects root access, run the deploy script as the authorized deployment user with Docker and approved access to the private env file, or clone the pinned checkout as root in an approved deployment directory. Avoid global Git safe-directory exceptions.

For interactive demos, prefer forwarding the EC2 HTTP port through SSH over sending credentials on HTTP. Set the origin to the address used by the demo browser, for example `http://localhost:8080` with `ssh -L 8080:127.0.0.1:80 ec2-user@<public-ip>`. Restrict direct HTTP to the approved demo source and use synthetic data. The public IPv4 can change on stop/start. Refresh the inventory and origin before repeating a public demo.

## 5. Verification and evidence

Record the goal, exact inputs or commands, expected and actual result, pass/fail, date and sanitized evidence for every case. Keep results from local and AWS environments distinct.

| Test | Execute and capture |
| --- | --- |
| T1 Reachability | From an approved source, call the EC2 gateway health endpoint. Over the approved demo connection, complete a renter booking and status check, then an owner listing/photo upload and booking decision. Record the revision and resulting record IDs. |
| T2 Cooperation | Capture `docker compose ps` and service logs using the AWS override and env-file arguments. Show `GET /api/health` and a database-backed list through Nginx. |
| T3 Persistence | Save a synthetic record, recreate the MongoDB container, and retrieve the same record. Record the EBS volume ID and mounted filesystem UUID. Repeat across an approved EC2 stop/start. |
| T4 Protected object versions | With a disposable key under `listing-photos/`, upload two synthetic versions using the authorized role, run `s3api list-object-versions`, then use `s3api get-object --version-id <prior-version>` and compare checksums. Retrieve a listing image through the app and check that anonymous direct S3 access to the known key returns access denied. Record version IDs and status codes. |
| T5 Recovery | After confirming snapshot and restored-volume allowance, gracefully stop Compose and EC2 for a consistent disk checkpoint. Snapshot the verified data volume, wait for completion, then restore to a separate volume in the correct AZ. Verify a synthetic marker or record on the restored data and leave the original untouched. |
| T6 Boundaries | Show the approved HTTP or SSH path. From a permitted testing environment, check that the project's external MongoDB port is blocked, and that SSH is blocked from an approved test source outside the administrative rule. Capture an allowed S3 action and an instructor-approved IAM denial or equivalent documented analysis. |
| T7 Automation | Run the inventory script and capture sanitized outputs across EC2/EBS and S3. Note any lab-specific permissions that restrict a command. |
| T8 Failure | Stop just the backend, capture the gateway failure and diagnostic logs, restore it with Compose, and repeat health and the synthetic workflow. |

For T5, use a consistent mount. With writes stopped, record a synthetic marker/checksum on the mounted disk, then stop EC2. Confirm the volume ID through `infra.sh inventory`. Use `aws ec2 create-snapshot --volume-id <verified-data-volume-id>`, wait with `aws ec2 wait snapshot-completed --snapshot-ids <snapshot-id>`, then use `aws ec2 create-volume --snapshot-id <snapshot-id> --availability-zone <same-az> --volume-type gp3`. Designate and tag the restored volume as a disposable test resource. Attach it separately, identify its device by its EBS volume ID, and mount it read-only at a temporary path with ext4 `ro,noload` to compare the marker checksum. Never mount the restore over the live MongoDB directory. Follow the instructor-approved fallback if snapshot/restore is unavailable. Perform no create/start operation if any allowance is unverified.

## 6. Stop, audit and tear down

1. Export sanitized test results and the actual resource diagram. Drain the app and stop the dedicated instance with `cloud/aws/infra.sh stop`. Confirm the waiter prints the stopped instance ID and rerun inventory.
2. Stopping the instance does not eliminate EBS, snapshot or S3 charges. Confirm which artifacts must be retained for the demonstration and which disposable resources the owner authorizes removal of.
3. For final teardown, delete the dedicated stack only after approval. The data volume and bucket have retention policies so stack deletion cannot silently discard project data. After verifying the stack/account and exporting required evidence, remove approved disposable restored volumes, snapshots, retained disk, and S3 versions and delete markers. A simple recursive S3 delete leaves prior versions behind. Inventory again, including public IP allocations, and record residual resources with an owner and removal time.

4. After recording the cleanup result, sign out of the AWS Console in the shared desktop. Remove only deployment-specific temporary credentials if they were configured. A closed browser tab does not stop AWS resources.

Local tests exercise the Compose merge and AWS image-storage behavior without making AWS API calls. The CloudFormation template is checked with `cfn-lint`. These checks do not establish lab permissions, service eligibility, deployed reachability, or backup recovery.
