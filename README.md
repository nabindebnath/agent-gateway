# agent-gateway
This setup will create:

* A Local Kubernetes Cluster (Kind).

* An OPA Server (running in Docker).

* A Redis Queue (running in Docker).

* The TypeScript Gateway (API & Producer).

* The Python Runner (Consumer & Executor).

<b>Prerequisites</b></br>
Ensure you have these installed:

* Docker & Docker Compose

* Node.js (v18+)

* Python (v3.10+)

* Kind (brew install kind)

* Kubectl

* OpenTofu or Terraform (brew install opentofu)

</br>
Create a dummy Terraform plan that the agent will try to deploy. Initialize the infra folder so we can generate a plan file. </br>

```
cd infra
tofu init
tofu plan -out=app.plan
cd ..
```
Initialize Node project. This is the server that accepts the Agent's request, checks OPA, and pushes to Redis. <br>
```
cd mcp
npm init -y
npm install express zod bullmq axios
npm install -D typescript @types/express @types/node ts-node
npx tsc --init
```
Setup Python environment. The runner listens to Redis, spawns the sandboxed environment, and runs the actual code. <br>
```
cd ../runner
python3 -m venv venv
source venv/bin/activate
pip install redis kubernetes
```
How to Run It (The End-to-End Test) <br>
1. Start the Cluster:
`kind create cluster`
2. Start Services (Redis & OPA):
`docker-compose up -d`
3. Start the Gateway:
```
cd mcp
npx ts-node src/server.ts
```
4. Start the Runner (in a new terminal):
```
cd runner
source venv/bin/activate
python worker.py
```
5. Trigger the Agent (Happy Path): Open a new terminal and act as the sre-bot:
```
curl -X POST http://localhost:8080/rpc \
  -H "Content-Type: application/json" \
  -H "x-actor: sre-bot" \
  -d '{
    "jsonrpc": "2.0",
    "id": "1",
    "method": "tools/call",
    "params": {
      "name": "apply_infra",
      "arguments": {
        "planPath": "infra/app.plan",
        "planHash": "12345", 
        "env": "prod",
        "idempotencyKey": "abc-1"
      }
    }
  }'
  ```
Result:

Gateway: `"Job enqueued"`

Runner Terminal: `"Starting Sandbox run-xxxx" -> "Applying Infrastructure" -> "Success" -> "Cleaning up"`


6. Trigger the Guardrail (Blocked Path): Act as deploy-bot trying to deploy to prod (which OPA denies):
```
curl -X POST http://localhost:8080/rpc \
  -H "Content-Type: application/json" \
  -H "x-actor: deploy-bot" \
  -d '{
    "jsonrpc": "2.0",
    "id": "2",
    "method": "tools/call",
    "params": {
      "name": "apply_infra",
      "arguments": {
        "planPath": "infra/app.plan",
        "planHash": "12345", 
        "env": "prod",
        "idempotencyKey": "abc-2"
      }
    }
  }'
  ```
Result: Gateway response: `403 Policy denied. The Runner never sees this job.`