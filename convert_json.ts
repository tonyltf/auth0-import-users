import { parse } from "https://deno.land/std@0.224.0/flags/mod.ts";
import { readLines } from "https://deno.land/std@0.224.0/io/read_lines.ts";

async function convertJsonLinesTojsonArray(inputPath: string, outputPath: string) {
  try {
    const inputFile = await Deno.open(inputPath, { read: true });
    const outputFile = await Deno.open(outputPath, { write: true, create: true, truncate: true });

    const writer = outputFile.writable.getWriter();

    await writer.write(new TextEncoder().encode("[\n"));

    let isFirstLine = true;
    for await (const line of readLines(inputFile)) {
      // Skip empty lines which can sometimes appear at the end of files
      if (line.trim() === "") {
        continue;
      }

      if (!isFirstLine) {
        await writer.write(new TextEncoder().encode(",\n"));
      }
      
      await writer.write(new TextEncoder().encode(line));
      isFirstLine = false;
    }

    await writer.write(new TextEncoder().encode("\n]"));

    writer.close();
    inputFile.close();

    console.log(`✅ Successfully converted ${inputPath} to a valid JSON array${outputPath}`);
    console.log('\nNext step - add metadata for Analyse access and create import job');
    console.log(`jq 'map(. +{app_metadata: {analyse_access: true} })' ${outputPath} > output.json`);
    console.log('deno --allow-env --allow-net --env import_users.ts --file output.json');
  } catch (error) {
    console.error(`❌ Error processing file:`, error);
  }
}

async function main() {
  const { file: inputFile } = parse(Deno.args);

  if (!inputFile) {
    console.log("Error: Please provide the path to the input file.");
    console.log("\nUsage:");
    console.log("  deno run --allow-read --allow-write <script.ts> --file <path_to_unzipped_export.json>");
    return;
  }
  
  const outputPath = inputFile.replace(/(\.json)?$/, ".valid.json");

  await convertJsonLinesTojsonArray(inputFile, outputPath);
}

main();

