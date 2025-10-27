import { parse } from "https://deno.land/std@0.224.0/flags/mod.ts";
import { delay } from "https://deno.land/std@0.224.0/async/delay.ts";

async function fetchWithRetry(
  url: string,
  options: RequestInit,
  maxRetries = 4,
  initialDelay = 1_000,
) {
  let attempt = 0;
  let currentDelay = initialDelay;

  while (attempt < maxRetries) {
    try {
      const response = await fetch(url, options);

      if (response.status === 429 && attempt < maxRetries - 1) {
        console.warn(
          `Rate limit hit. Retrying in ${currentDelay / 1000}s... (Attempt ${attempt + 1}/${maxRetries})`
        );
        await delay(currentDelay);
        attempt++;
        currentDelay *= 2;
        continue;
      }

      return response;
    } catch (error) {
      console.error(`A network error occurred: ${error.message}. Retrying...`);
      if (attempt < maxRetries - 1) {
        await delay(currentDelay);
        attempt++;
        currentDelay *= 2;
        continue;
      }
      throw error;
    }
  }
  return new Response("Exhausted all retries due to rate limiting.", { status: 429 });
}

async function getJobStatus(jobId: string, tenant: string, token: string) {
  try {
    const url = `https://${tenant}.auth0.com/api/v2/jobs/${jobId}`;
    const options = {
      headers: new Headers({
        "Authorization": `Bearer ${token}`,
        "Accept": "application/json",
      }),
    };

    const response = await fetchWithRetry(url, options);

    if (!response.ok) {
      console.error(`❌ Error fetching job status for ${jobId}: ${response.status} ${response.statusText}`);
      console.error(await response.text());
      return null;
    }

    return await response.json();
  } catch (error) {
    console.error(`❌ Critical error fetching job status for ${jobId}:`, error);
    return null;
  }
}

async function downloadExportedFile(url: string, fileName: string) {
    try {
        console.log(`Downloading file from: ${url}`);
        const response = await fetch(url);

        if (!response.ok || !response.body) {
            console.error(`❌ Failed to download file: ${response.status} ${response.statusText}`);
            return false;
        }

        const file = await Deno.open(fileName, { write: true, create: true });
        await response.body.pipeTo(file.writable);

        console.log(`\n✅ File successfully downloaded and saved as: ${fileName}`);
        console.log('\nNext step - extract json file and convert JSON into correct format:');
        console.log(`gunzip ${fileName} && deno run --allow-read --allow-write convert_json.ts --file ${fileName.replace('.gz', '')}`);
        return true;

    } catch (error) {
        console.error(`❌ Critical error downloading file:`, error);
        return false;
    }
}


async function main() {
  const tenant = Deno.env.get("FROM_AUTH0_TENANT");
  const token = Deno.env.get("FROM_AUTH0_TOKEN");

  const { 'job-id': jobId } = parse(Deno.args);

  if (!jobId || !tenant || !token) {
    console.log("Error: Missing required inputs.");
    console.log("\nUsage: ");
    console.log("  1. Set environment variables for your tenant and token.");
    console.log("  2. Run the script with the job ID from the export script:");
    console.log("     deno run --allow-env --allow-net --allow-write <script.ts> --job-id <job_id>");
    return;
  }

  console.log(`Polling status for export job: ${jobId}`);
  const maxPollAttempts = 20;
  const pollInterval = 5_000;

  for (let i = 0; i < maxPollAttempts; i++) {
    const jobDetails = await getJobStatus(jobId, tenant, token);

    if (!jobDetails) {
      console.log("Could not retrieve job details. Exiting.");
      return;
    }

    switch (jobDetails.status) {
      case "completed":
        console.log("✅ Job completed!");
        if (jobDetails.location) {
          const fileName = `export-${jobId}.json.gz`;
          await downloadExportedFile(jobDetails.location, fileName);
        } else {
          console.error("❌ Job is complete, but no download location was provided.");
        }
        return;
      
      case "failed":
        console.error("❌ Job failed.");
        if (jobDetails.error) {
          console.error("Error details:", jobDetails.error);
        }
        return;

      case "pending":
      case "processing":
        console.log(`Job status is '${jobDetails.status}'. Waiting ${pollInterval / 1000}s... (Attempt ${i + 1}/${maxPollAttempts})`);
        await delay(pollInterval);
        break;

      default:
        console.error(`Unknown job status: '${jobDetails.status}'. Exiting.`);
        return;
    }
  }

  console.error("Polling timed out. The job did not complete in the expected time. Please check the Auth0 dashboard.");
}

main();

