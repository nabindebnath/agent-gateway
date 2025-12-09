import redis
import json
import uuid
import subprocess
import os
import time

# Connect to Redis
r = redis.Redis(host='localhost', port=6379, db=0)
QUEUE_NAME = "infra-jobs"

def execute_job(job_data):
    job_id = job_data.get('id', 'unknown')
    data = job_data.get('data', {})
    
    namespace = f"run-{uuid.uuid4().hex[:8]}"
    print(f"[{job_id}] Starting Sandbox: {namespace}")

    try:
        # 1. Create Ephemeral Namespace
        subprocess.run(["kubectl", "create", "ns", namespace], check=True)
        
        # 2. Execute Tofu/Terraform (Simulated Apply)
        # In a real scenario, we would isolate the tofu run inside the namespace or a container
        # For this local demo, we just run it against the cluster
        cmd = ["tofu", "apply", "-auto-approve", "../infra/app.plan"]
        print(f"[{job_id}] Applying Infrastructure...")
        subprocess.run(cmd, check=True)
        
        print(f"[{job_id}] Success!")
        
    except subprocess.CalledProcessError as e:
        print(f"[{job_id}] FAILED: {e}")
    finally:
        # 3. Cleanup
        print(f"[{job_id}] Cleaning up sandbox {namespace}")
        subprocess.run(["kubectl", "delete", "ns", namespace, "--wait"], check=False)

def main():
    print("Runner Worker Listening...")
    while True:
        # Simple polling of the BullMQ list (BullMQ uses specific keys, simpler to just use generic list for demo or assume BullMQ structure)
        # Note: BullMQ uses Lua scripts and Hashes. To keep this Python script simple without a heavy BullMQ library, 
        # we will assume the Gateway just pushed to a standard Redis List for this demo, 
        # OR we rely on the Node.js side to push to a simple list.
        # FIX: Let's make server.ts push to a simple list for compatibility with this simple Python script.
        # Change server.ts: jobQueue.add(...) -> client.lpush("infra-jobs", JSON.stringify(...))
        # But since we used BullMQ in server.ts, let's just write a Python BullMQ consumer? 
        # EASIER: Just use a raw Redis list for the "Runner" demo.
        
        # Assuming raw redis list for simplicity of the tutorial code:
        task = r.brpop("simple-queue", 0)
        if task:
            job_data = json.loads(task[1])
            execute_job(job_data)

if __name__ == "__main__":
    main()