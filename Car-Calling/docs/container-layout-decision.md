# CC10 — Container layout for Car Calling

**Question.** How should we run React, Express and MongoDB together on the single Linux EC2 host planned for the Learner Lab?

| Layout | Service separation and networking | Reproducibility and complexity |
| --- | --- | --- |
| Combined web and API container, with a separate MongoDB container | One host port and one application container to manage. The API and static web server share a lifecycle. MongoDB can still remain private. | Fewer containers, but the combined runtime must supervise both processes and coordinate independent frontend and backend changes. |
| Separate Nginx, Express and MongoDB containers | Nginx serves compiled React assets and proxies same-origin API calls to Express. MongoDB is isolated on an internal Compose network shared only with Express. | Each component has a clear build, runtime, restart policy and health check. Compose adds a second network and Nginx configuration to manage. |

**Choice.** Use three Compose services. Publish only the Nginx port and address Express and MongoDB by service name. Keep MongoDB data on a named volume locally. The cloud rollout will bind MongoDB data to an attached EBS volume as tracked in the [upstream EBS issue](https://github.com/Basmala-ElKady/CloudOps-Platform/issues/72).

**Measured locally.** Docker reported a frontend image size of 561,596,833 bytes for the original Vite development image and 55,537,961 bytes for the multi-stage Nginx image, a 90.1% reduction on Linux/amd64. The API recovered through Nginx after the API container was replaced. The image comparison measures the build/runtime change, rather than isolating the effect of service separation. See the [measurement method and verification results](../ReadMe.md#measured-frontend-image-size).

**Limitations.** All three services still share the host and Availability Zone. The measurement does not establish EC2 memory use, cost or throughput. A tighter host memory budget would warrant profiling both AWS workflows on the smallest eligible instance.

**Sources.** [Docker Compose networking](https://docs.docker.com/compose/how-tos/networking/) and [Docker multi-stage builds](https://docs.docker.com/build/building/multi-stage/).
