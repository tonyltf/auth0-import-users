import { parse } from "https://deno.land/std@0.224.0/flags/mod.ts";

// --- Helper function to handle fetch requests with retry logic for rate limiting ---
async function fetchWithRetry(
  url: string,
  options: RequestInit,
  maxRetries = 4,
  initialDelay = 1000, // 1 second
) {
  let attempt = 0;
  let delay = initialDelay;

  while (attempt < maxRetries) {
    try {
      const response = await fetch(url, options);

      // If the response status is 429 (Too Many Requests), wait and retry.
      if (response.status === 429 && attempt < maxRetries - 1) {
        console.warn(
          `Rate limit hit. Retrying in ${delay / 1000}s... (Attempt ${attempt + 1}/${maxRetries})`
        );
        await new Promise(resolve => setTimeout(resolve, delay));
        attempt++;
        delay *= 2; // Exponential backoff
        continue; // Try the request again
      }

      // For any other status, return the response immediately.
      return response;
    } catch (error) {
      console.error(`A network error occurred: ${error.message}. Retrying...`);
      if (attempt < maxRetries - 1) {
        await new Promise(resolve => setTimeout(resolve, delay));
        attempt++;
        delay *= 2;
        continue;
      }
      // If all retries fail due to network errors, throw the last error.
      throw error;
    }
  }
  // This part is a fallback to return a "Too Many Requests" response if all retries are exhausted.
  return new Response("Exhausted all retries due to rate limiting.", { status: 429 });
}


// --- Function to create a user export job ---
async function createExportJob(tenant: string, token: string) {
  try {
    const url = `https://${tenant}.auth0.com/api/v2/jobs/users-exports`;

    // Define the fields to be exported and their corresponding column names in the output file.
    const fields = [
      { "name": "user_id", "export_as": "id" },
      { "name": "nickname", "export_as": "nickname" },
      { "name": "name", "export_as": "name" },
      { "name": "email", "export_as": "email" },
      { "name": "email_verified", "export_as": "email_verified" },
      { "name": "created_at", "export_as": "created_at" },
      { "name": "updated_at", "export_as": "updated_at" },
      { "name": "app_metadata", "export_as": "app_metadata" }
    ];

    const body = {
      // To export from a specific database connection, add: "connection_id": "con_xxxxxxxxxxxxxxxx",
      "format": "json",
      "fields": fields
    };

    const options: RequestInit = {
      method: "POST",
      headers: new Headers({
        "Authorization": `Bearer ${token}`,
        "Content-Type": "application/json",
        "Accept": "application/json",
      }),
      body: JSON.stringify(body),
    };

    const response = await fetchWithRetry(url, options);

    if (!response.ok) {
      console.error(`❌ Failed to create export job: ${response.status} ${response.statusText}`);
      console.error(await response.text());
      return null;
    }

    return await response.json();

  } catch (error) {
    console.error("❌ Critical error creating export job:", error);
    return null;
  }
}

// --- Main function to run the script ---
async function main() {
  // --- Read Environment Variables ---
  const tenant = Deno.env.get("FROM_AUTH0_TENANT");
  const token = Deno.env.get("FROM_AUTH0_TOKEN");

  // --- Validate Inputs ---
  if (!tenant || !token) {
    console.log("Error: Missing required environment variables.");
    console.log("\nUsage: ");
    console.log("  1. Set environment variables for your tenant and token:");
    console.log("     export FROM_AUTH0_TENANT='your-tenant'");
    console.log("     export FROM_AUTH0_TOKEN='your-management-api-token'");
    console.log("\n  2. Or place them in a .env file and run with the --env flag.");
    console.log("\n  3. Run the script:");
    console.log("     deno run --allow-env --allow-net <script.ts>");
    return;
  }

  console.log(`Requesting user export for tenant: ${tenant}...`);

  const jobDetails = await createExportJob(tenant, token);

  if (jobDetails) {
    console.log("\n✅ Successfully created user export job!");
    console.log("Job Details:", jobDetails);
    console.log("\nNext step - run the following command to job status and download the results:");
    console.log(`deno --allow-env --env --allow-net check_export_job.ts --job-id ${jobDetails.id}`)
  }
}

// Run the main function
main();

