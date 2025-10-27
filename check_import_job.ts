import { parse } from "https://deno.land/std@0.224.0/flags/mod.ts";

async function fetchWithRetry(
  url: string,
  options: RequestInit,
  maxRetries = 4,
  initialDelay = 1_000, 
) {
  let attempt = 0;
  let delay = initialDelay;

  while (attempt < maxRetries) {
    try {
      const response = await fetch(url, options);

      if (response.status === 429 && attempt < maxRetries - 1) {
        console.warn(
          `Rate limit hit. Retrying in ${delay / 1000}s... (Attempt ${attempt + 1}/${maxRetries})`
        );
        await new Promise(resolve => setTimeout(resolve, delay));
        attempt++;
        delay *= 2;
        continue;
      }

      return response;
    } catch (error) {
      console.error(`A network error occurred: ${error.message}. Retrying...`);
      if (attempt < maxRetries - 1) {
        await new Promise(resolve => setTimeout(resolve, delay));
        attempt++;
        delay *= 2;
        continue;
      }
      throw error;
    }
  }
  return new Response("Exhausted all retries due to rate limiting.", { status: 429 });
}

async function getJobErrors(jobId: string, tenant: string, token: string) {
  try {
    const url = `https://${tenant}.auth0.com/api/v2/jobs/${jobId}/errors`;
    const options = {
      headers: new Headers({
        "Authorization": `Bearer ${token}`,
        "Accept": "application/json",
      }),
    };

    const response = await fetchWithRetry(url, options);

    if (!response.ok) {
      console.error(`Error fetching job errors: ${response.status} ${response.statusText}`);
      console.error(await response.text());
      return null;
    }

    return await response.json();
  } catch (error) {
    console.error("Failed to get job errors:", error);
    return null;
  }
}

async function getUserByEmail(email: string, tenant: string, token: string) {
  try {
    const encodedEmail = encodeURIComponent(email);
    const url = `https://${tenant}.auth0.com/api/v2/users-by-email?email=${encodedEmail}`;
    const options = {
      headers: new Headers({
        "Authorization": `Bearer ${token}`,
        "Accept": "application/json",
      }),
    };

    const response = await fetchWithRetry(url, options);

    if (!response.ok) {
      console.error(`Error fetching user by email ${email}: ${response.status} ${response.statusText}`);
      console.error(await response.text());
      return null;
    }

    const users = await response.json();
    if (Array.isArray(users) && users.length > 0) {
      return users[0];
    }
    return null;

  } catch (error) {
    console.error(`Failed to get user by email ${email}:`, error);
    return null;
  }
}

async function patchUserMetadata(userId: string, tenant: string, token: string) {
  try {
    const url = `https://${tenant}.auth0.com/api/v2/users/${userId}`;
    const options: RequestInit = {
      method: "PATCH",
      headers: new Headers({
        "Authorization": `Bearer ${token}`,
        "Content-Type": "application/json",
        "Accept": "application/json",
      }),
      body: JSON.stringify({
        app_metadata: {
          analyse_access: true,
        },
      }),
    };

    const response = await fetchWithRetry(url, options);

    if (!response.ok) {
      console.error(`❌ Failed to patch user ${userId}: ${response.status} ${response.statusText}`);
      console.error(await response.text());
      return false;
    }

    console.log(`✅ Successfully patched user: ${userId}`);
    return true;

  } catch (error) {
    console.error(`❌ Critical error patching user ${userId}:`, error);
    return false;
  }
}

async function main() {
  const tenant = Deno.env.get("AUTH0_TENANT");
  const token = Deno.env.get("AUTH0_TOKEN");

  const { 'job-id': jobId } = parse(Deno.args);

  if (!jobId || !tenant || !token) {
    console.log("Error: Missing required inputs.");
    console.log("\nUsage: ");
    console.log("  1. Set environment variables for your tenant and token:");
    console.log("     export AUTH0_TENANT='your-tenant'");
    console.log("     export AUTH0_TOKEN='your-management-api-token'");
    console.log("\n  2. Or place them in a .env file and run with the --env flag.");
    console.log("\n  3. Run the script with the job ID from the previous import script:");
    console.log("     deno run --allow-env --allow-net <script.ts> --job-id <job_id>");
    return;
  }

  console.log(`Checking for errors in job: ${jobId}`);
  const errors = await getJobErrors(jobId, tenant, token);

  if (!errors || !Array.isArray(errors) || errors.length === 0) {
    console.log("No errors found or failed to retrieve errors for the job.");
    return;
  }

  let duplicatedUserCount = 0;

  for (const errorDetail of errors) {
    const isDuplicated = errorDetail.errors && errorDetail.errors.some(
      (e: { code: string }) => e.code === "DUPLICATED_USER"
    );

    if (isDuplicated && errorDetail.user && errorDetail.user.email) {
      duplicatedUserCount++;
      console.log(`Found duplicated user record for email: ${errorDetail.user.email}. Fetching existing user...`);
      
      const existingUser = await getUserByEmail(errorDetail.user.email, tenant, token);

      if (existingUser && existingUser.user_id) {
        console.log(`Found existing user ID: ${existingUser.user_id}. Attempting to patch...`);
        await patchUserMetadata(existingUser.user_id, tenant, token);
      } else {
        console.error(`❌ Could not find an existing user with email: ${errorDetail.user.email}`);
      }
    }
  }

  if (duplicatedUserCount === 0) {
    console.log("No 'DUPLICATED_USER' errors found in this job.");
  } else {
    console.log(`\nFinished processing. Attempted to patch metadata for ${duplicatedUserCount} duplicated user(s).`);
  }
}

main();
