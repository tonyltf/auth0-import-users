import { parse } from "https://deno.land/std@0.224.0/flags/mod.ts";

async function importUsers(filePath: string, tenant: string, token: string, connectionId: string) {
  try {
    const formData = new FormData();
    const fileBytes = await Deno.readFile(filePath);
    const usersFileBlob = new Blob([fileBytes], { type: "application/json" });

    formData.append('users', usersFileBlob, 'users.json');
    formData.append('connection_id', connectionId);
    formData.append('send_completion_email', 'false');

    const url = `https://${tenant}.auth0.com/api/v2/jobs/users-imports`;

    const headers = new Headers();
    headers.append("Authorization", `Bearer ${token}`);
    headers.append("Accept", "application/json");

    const response = await fetch(url, {
      method: "POST",
      headers: headers,
      body: formData,
    });

    return response;
  } catch (error) {
    console.error("Error during user import process:", error);
    return null;
  }
}

async function main() {
  const tenant = Deno.env.get("AUTH0_TENANT");
  const token = Deno.env.get("AUTH0_TOKEN");
  const connectionId = Deno.env.get("AUTH0_CONNECTION_ID");

  const { file } = parse(Deno.args);

  if (!file || !tenant || !token || !connectionId) {
    console.log("Error: Missing required inputs.");
    console.log("\nUsage: ");
    console.log("  1. Set environment variables for your tenant, token, and connection ID:");
    console.log("     export AUTH0_TENANT='your-tenant'");
    console.log("     export AUTH0_TOKEN='your-management-api-token'");
    console.log("     export AUTH0_CONNECTION_ID='your-connection-id'");
    console.log("\n  2. Or place them in a .env file and run with the --env flag.");
    console.log("\n  3. Run the script with the path to your user file:");
    console.log("     deno run --allow-read --allow-env --allow-net <script.ts> --file <path_to_users.json>");
    return;
  }

  console.log(`Starting user import for tenant '${tenant}' from file '${file}'...`);
  const response = await importUsers(file, tenant, token, connectionId);

  if (response) {
    const responseData = await response.json();
    if (response.ok) {
        console.log("\n✅ User import job created successfully!");
        console.log("Job Details:", responseData);
        console.log("\nNext step - check import job and fix duplicated users");
        console.log(`deno --allow-env --allow-net --env check_import_job.ts --job-id ${responseData.id}`);
    } else {
        console.error("\n❌ Failed to create user import job.");
        console.error("API Response:", responseData);
    }
  }
}

main();
