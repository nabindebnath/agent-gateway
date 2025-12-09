import express from "express";
import { z } from "zod";
import axios from "axios";
import { createClient } from 'redis';
import * as crypto from 'crypto'; // For generating unique IDs

const app = express();
app.use(express.json());

// --- 1. Redis Client Setup ---
// The client will attempt to connect to the redis service defined in docker-compose.yml
const redisClient = createClient({
  url: 'redis://localhost:6379'
});

redisClient.on('error', (err: Error) => console.error('Redis Client Error', err.message));

// --- 2. Schema Definition ---
// Simplified Zod schema for input validation
const ApplyInfraParams = z.object({
  planPath: z.string(),
  planHash: z.string(),
  env: z.string(),
  idempotencyKey: z.string()
});

// --- 3. Helper to check OPA ---
async function authorize(input: any): Promise<boolean> {
  try {
    const response = await axios.post("http://localhost:8181/v1/data/agent/authz", { input });

    if (response.status === 200) {
        if (response.data.result?.allow === true) {
            return true;
        } else {
            // This is a POLICY DENIAL (OPA returned 200 OK, but policy result was 'false')
            console.log("OPA Denial (Policy Failure):", JSON.stringify(response.data));
            return false;
        }
    }
    return false;

  } catch (error: any) {
    // This block catches NETWORK/SYSTEM ERRORS (e.g., OPA not running, or Axios caught a 404/500 from OPA)
    console.error("CRITICAL: OPA Check Failed. Is OPA running & healthy?");
    if (error.response) {
        console.error(`OPA Status: ${error.response.status}, Data: ${JSON.stringify(error.response.data)}`);
    } else if (error.code === 'ECONNREFUSED') {
        console.error("Error: OPA is NOT running or accessible on port 8181.");
    } else {
        console.error("General error:", error.message);
    }
    // Fail safe: deny request if OPA check is unreliable
    return false; 
  }
}

// --- 4. The JSON-RPC Endpoint ---
app.post("/rpc", async (req, res) => {
  const { id, method, params } = req.body;
  
  // Mock Authentication (In real life, read JWT header)
  const actor = { id: req.headers["x-actor"] || "sre-bot" }; 

  if (method === "tools/call" && params.name === "apply_infra") {
    // 1. Validate Input
    const parsed = ApplyInfraParams.safeParse(params.arguments);
    console.log(parsed.data);
    if (!parsed.success) {
      console.log(`[BLOCK] Invalid parameters from ${actor.id}`);
      return res.status(400).json({ error: "Invalid params" });
    }

    console.log(new Date().toISOString())
    // 2. Check OPA
    const allowed = await authorize({
      action: "apply_infra",
      actor,
      plan: parsed.data,
      time: new Date().toISOString()
    });

    if (!allowed) {
      console.log(`[BLOCK] Policy denied for ${actor.id} to ${parsed.data.env}`);
      return res.status(403).json({ error: "Policy denied" });
    }

    // 3. Add to Queue
    const jobId = crypto.randomBytes(8).toString('hex');
    const jobPayload = {
        id: jobId,
        data: { ...parsed.data, actorId: actor.id }
    };

    try {
        // Push the job to the simple-queue list (Compatible with Python BRPOP)
        await redisClient.lPush("simple-queue", JSON.stringify(jobPayload));
        
        console.log(`[ACCEPT] Job enqueued: ${jobId}`);
        
        return res.json({ jsonrpc: "2.0", id, result: { accepted: true, jobId: jobId } });

    } catch (e: unknown) {
        const error = e as Error;
        console.error("Error pushing job to Redis:", error.message);
        return res.status(500).json({ error: "Queueing failed" });
    }

  } else if (method === "tools/list") {
      // MCP Discovery method (Tool definition)
      return res.json({
          jsonrpc: "2.0",
          id,
          result: {
              tools: [
                  { 
                      name: "apply_infra", 
                      description: "Apply an OpenTofu/Terraform plan in sandbox", 
                      // In a real implementation, you would expose the full Zod shape here
                      inputSchema: {} 
                  }
              ]
          }
      });
  }

  res.status(404).json({ error: "Method not found or unknown" });
});


// --- 5. Main Initialization Function ---
async function initialize() {
    try {
        // Wait for Redis connection before starting the HTTP server
        await redisClient.connect();
        console.log("Redis client connected successfully.");

        app.listen(8080, () => {
            console.log("Gateway running on port 8080");
        });
    } catch (err) {
        console.error("Failed to initialize Redis connection or start server:", err);
        process.exit(1);
    }
}

initialize();