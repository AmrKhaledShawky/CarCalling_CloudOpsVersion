<div align="center">
  <img src="https://capsule-render.vercel.app/api?type=waving&color=gradient&height=200&section=header&text=CAR%20CALLING%20PLATFORM&fontSize=40&fontColor=ffffff&animation=fadeIn" />

  **Scalable Full-Stack Car Rental Solution** 

  <a href="https://github.com/Basmala-ElKady">
    <img src="https://readme-typing-svg.demolab.com/?lines=MERN%20STACK;ROLE-BASED%20ACCESS;LAYERED%20ARCHITECTURE;DOCKER%20READY&font=Fira%20Code&center=true&width=500&height=40&color=36BCF7&vCenter=true&size=24" />
  </a>
</div>

---

# Car Calling Platform

A comprehensive **Full-Stack** car rental ecosystem designed for high scalability and secure role-based operations. The platform bridges the gap between car owners (**Landlords**) and renters (**Tenants**) with dedicated modules for **Delivery** and **Admin** management.

---

## System Architecture

This project follows a **Layered Architecture** (Clean Architecture principles) to ensure separation of concerns and ease of testing.

### Backend (Node.js & Express)
The backend is structured into distinct layers:
- **Routes:** API endpoint definitions.
- **Middlewares:** Authentication (JWT), Authorization (RBAC), and Request Validation.
- **Controllers:** Orchestrating the flow between requests and services.
- **Services:** Housing the core **Business Logic** (Pricing, Booking Rules, Status Management).
- **Models:** MongoDB schemas with Mongoose for data persistence.

### Frontend (React & Vite)
- **State Management:** Context API for Global Auth & User Roles.
- **Routing:** Protected routes based on user permissions.
- **UI:** Modular component structure for high reusability.

---

## Tech Stack

| Layer | Technology |
|---|---|
| **Frontend** | React (Vite), React Router, Axios, TailwindCSS |
| **Backend** | Node.js, Express.js |
| **Database** | MongoDB with Mongoose |
| **DevOps** | Docker, Docker Compose |
| **Tools** | Postman (API Testing), Git/GitHub |

---

## User Roles & Features

### Renter
- **Smart Booking:** Real-time availability check and price calculation.
- **Verification:** Mandatory profile verification before renting.
- **Condition Logs:** Upload car photos before/after rental.

### Owner
- **Fleet Management:** Add/Edit cars and track their rental status.
- **User Control:** Ability to block problematic users from renting their cars.

### Delivery Personnel
- **Task Management:** View assigned car delivery tasks.
- **Visual Proof:** Upload handover photos for security.

### Admin
- **Analytics:** Dashboard for system-wide performance and reports.
- **Governance:** Manage users, car listings, and system notifications.

---

## Getting Started

### Prerequisites
- Node.js installed
- Docker (Optional for containerized setup)

### Setup & Installation

1. **Clone the repository:**
   ```bash
   git clone https://github.com/AmrKhaledShawky/CarCalling_CloudOpsVersion.git
   cd CarCalling_CloudOpsVersion/Car-Calling
   ```

2. **Backend Setup:**
    ```bash
    cd backend
    npm install
    # Create .env from .env.example and set MONGODB_URI and JWT secrets
    npm start

3. **Frontend Setup:**
    ```bash
    cd frontend
    npm install
    npm run dev

## Docker Compose deployment

Use Docker with Compose v2.23.1 or later for the inline MongoDB initialization config. Run these commands from `Car-Calling/`, the directory containing `compose.yaml`.

1. Copy the environment template and generate a different value for each of the four blank secrets. Keep `.env` local.

   ```sh
   cp .env.example .env
   chmod 600 .env
   openssl rand -hex 32
   ```

   Repeat the last command for `MONGO_ROOT_PASSWORD`, `MONGO_APP_PASSWORD`, `JWT_SECRET`, and `JWT_REFRESH_SECRET`, then paste the values into `.env`. Keep the application database password hexadecimal so it can be used directly in the MongoDB URI. Set `APP_ORIGIN` when serving the app at a different hostname or behind HTTPS.

2. Validate the Compose file, build the application images, and wait for the services to become healthy.

   ```sh
   docker compose config --quiet
   docker compose build
   docker compose up -d --wait --wait-timeout 120
   docker compose ps
   ```

3. Open [the local frontend](http://localhost:5173) and check the proxy and database-backed API.

   ```sh
   curl -fsS http://localhost:5173/api/health
   curl -fsS http://localhost:5173/api/public/cars
   docker compose logs --tail=30 frontend backend mongo
   ```

The frontend serves the built React app with Nginx and forwards `/api` and `/uploads` to `backend:5001` on the app network. Express reaches `mongo:27017` on the internal database network. The only host port is the frontend, bound to loopback by default. MongoDB initializes a user with read/write access to the application database, and stores its data in the `mongo_data` named volume. The initialization script runs on an empty volume. Changing the passwords in `.env` alone does not rotate users in an existing database.

### Troubleshooting and recovery

If startup fails, inspect service status and logs. If MongoDB is unhealthy, look for initialization or authentication errors. If the browser reports HTTP 502 on an API request, inspect the frontend and backend logs and check the backend health status.

```sh
docker compose ps -a
docker compose logs --tail=50 frontend backend mongo
docker inspect --format '{{.State.Health.Status}}' "$(docker compose ps -q backend)"
```

On a local test deployment, stop the API and use the gateway logs to diagnose a 502. If the first request times out while Nginx refreshes its DNS cache, repeat the request before bringing the API back.

```sh
docker compose stop backend
curl -sS --max-time 10 -o /dev/null -w '%{http_code}\n' http://localhost:5173/api/health
docker compose logs --tail=10 frontend backend
docker compose up -d --wait --wait-timeout 120
curl -fsS http://localhost:5173/api/health
```

Restart the existing backend container, then recreate it and verify the API again.

```sh
docker compose restart backend
docker compose up -d --wait --wait-timeout 120
docker compose rm --stop --force backend
docker compose up -d --no-deps --wait --wait-timeout 120 backend
curl --retry 5 --retry-all-errors --retry-delay 2 -fsS http://localhost:5173/api/health
```

`docker compose down` removes the containers and networks while retaining MongoDB data. Run `docker compose up -d --wait --wait-timeout 120` to bring the deployment back. To test a fresh database without touching existing data, use a distinct project name and an unused port. The example assumes the default loopback bind and overrides the public origin for that port.

```sh
APP_PORT=5183 APP_ORIGIN=http://localhost:5183 docker compose -p car-r6-fresh up -d --build --wait --wait-timeout 120
curl -fsS http://localhost:5183/api/public/cars
APP_PORT=5183 docker compose -p car-r6-fresh down
```

### Image and runtime improvements

- **Multi-stage frontend build.** Node installs the locked dependencies and runs Vite in the build stage. The runtime stage contains Nginx and the compiled site. Vite, Node, and the development dependencies stay in the build stage. The backend also uses `npm ci --omit=dev` and caches package downloads during builds.
- **Non-root application processes.** The backend runs as the image's `node` user. The frontend uses the unprivileged Nginx image on port 8080. This limits what a compromised process can modify inside its container. Compose also checks MongoDB and the API before starting dependent services, and uses `unless-stopped` for each service.


#### Measured frontend image size

Docker 29.9.2 on Linux/amd64 reported these local image sizes using `docker image inspect --format '{{.Size}}'`. The baseline was built from commit `a7b55d8` with its original Vite development Dockerfile. The updated image serves the same app source as a production build.

| Frontend image | Bytes | MB |
| --- | ---: | ---: |
| Original Vite development image | 561,596,833 | 561.6 |
| Multi-stage Nginx image | 55,537,961 | 55.5 |

The frontend image decreased by **90.1%**. These are Docker's reported image sizes, which differ from compressed registry transfer sizes. Both builds used the workspace proxy CA as a temporary BuildKit build secret for npm. The CA was absent from the runtime images.

```sh
docker image inspect "$(docker compose images -q frontend)" --format '{{.Os}}/{{.Architecture}} {{.Size}} bytes'
docker compose exec frontend id -u
docker compose exec backend id -u
```


#### Verification results

On Docker 29.9.2 and Compose 2.40.3, all three services became healthy with an empty MongoDB volume. The frontend served the React app and its assets, and the public cars API returned HTTP 200 through Nginx. Only the frontend had a published port. The frontend ran as UID 101 and the backend as UID 1000.

Stopping the backend produced HTTP 502 and an upstream error in the Nginx logs. Starting the backend restored HTTP 200. Restarting retained the backend container ID, and removing and recreating the backend changed its ID while restoring proxy access. A test account registered through the API could still log in after `docker compose down` and `up`, confirming that MongoDB data persisted.

---

<div align="center">
  <i>Developed with precision and clean code principles.</i>
  <br>
  <img src="https://capsule-render.vercel.app/api?type=waving&color=gradient&height=120&section=footer" />
</div>
