export function parseArgs(argv) {
  const args = { _: [] };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (!arg.startsWith('--')) {
      args._.push(arg);
      continue;
    }

    const [key, inlineValue] = arg.slice(2).split('=', 2);
    const next = argv[index + 1];

    if (inlineValue !== undefined) {
      args[key] = inlineValue;
    } else if (next && !next.startsWith('--')) {
      args[key] = next;
      index += 1;
    } else {
      args[key] = true;
    }
  }

  return args;
}

export function printHelp() {
  console.log(`Usage:
  npm run start -- <command> [options]

Commands:
  generate       Generate one tweet with the configured LLM
  config:update  Fetch current X web defaults into config.local.json
  autopost       Auto-generate and post at random intervals
  post           Post one tweet or show dry-run payload
  follow         Follow one user from a configured account
  unfollow       Unfollow one user from a configured account
  autofollow     Follow random users from target list with delays
  schedule:run   Process due scheduled posts once
  schedule:watch Watch queue and process due scheduled posts repeatedly

Common options:
  --config <file>       Config file path, default config.local.json
  --queue <file>        Queue file path
  --text <text>         Tweet text
  --topic <topic>       Topic for LLM generation
  --file <file>         Read tweet text from file
  --id <id>             Queue item id
  --post                Post generated LLM text after generation
  --user-id <id>        Target X user id for follow/unfollow
  --username <name>     Target X username for follow/unfollow
  --accounts <ids>      Comma-separated accounts for autofollow
  --targets <names>     Comma-separated autofollow targets
  --targets-file <file> Newline-separated autofollow targets
  --min <n> --max <n>   Random autofollow count range, default 10-15
  --min-delay-seconds <n> --max-delay-seconds <n> Delay range, default 45-120
  --dry-run             Do not send Twitter request
  --live                Send Twitter request
  --once                Run one autopost cycle and exit
  --min-minutes <n>     Minimum random autopost delay in minutes
  --max-minutes <n>     Maximum random autopost delay in minutes
  --max-posts-per-day <n> Limit successful live autoposts per day
  --verbose            Show full dry-run payload/debug details
`);
}
