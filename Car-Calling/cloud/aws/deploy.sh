#!/usr/bin/env bash
set -euo pipefail

project_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$project_dir"
revision=${1:?Pass the full verified Git revision to deploy}
env_file=${2:-/etc/car-calling/app.env}
[[ $(git rev-parse HEAD) == "$revision" && -z $(git status --porcelain) ]]
[[ -f $env_file && $(stat -c %a "$env_file") =~ ^(400|600)$ ]]

expected_uuid="$(cat /etc/car-calling/ebs.uuid)"
actual_uuid="$(findmnt --noheadings --output UUID --mountpoint /srv/car-calling-data)"
[[ -n $expected_uuid && $actual_uuid == "$expected_uuid" ]] ||
  { printf '%s\n' 'The expected MongoDB EBS filesystem is not mounted.' >&2; exit 1; }

docker compose --env-file "$env_file" -f compose.yaml -f compose.aws.yaml config --quiet
docker compose --env-file "$env_file" -f compose.yaml -f compose.aws.yaml up --build -d --wait --wait-timeout 180
docker compose --env-file "$env_file" -f compose.yaml -f compose.aws.yaml ps
