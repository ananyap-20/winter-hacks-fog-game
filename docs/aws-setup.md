# AWS setup

How the AWS account is set up and how the backend gets deployed. **The backend is deployed** as stack `fog-dev` in `ap-south-1` (the address is in `docs/ananya-status.md`). Amplify is not connected yet. Nothing in this repo needs AWS to build or test.

## Decisions

- **Plan:** AWS Free plan.
- **Region:** `ap-south-1` (Mumbai), for everything.
- **Budgets:** none. Deliberate. This means nothing will warn about spend, so look at the Billing console now and then.
- **Who deploys:** only Ananya. Teammates don't need AWS access. They call the API URL, and the game works without it (see `src/api/`).
- **Free tier only.** Every resource is sized to stay inside the always-free limits, and the notes below say which ones aren't always free.
- **Bedrock only for `POST /coach`.** `/debrief` is still template text. `/coach` calls one model (`BedrockModelId` in `backend/template.yaml`, default `in.anthropic.claude-haiku-5-5`, India profile) and falls back to template text if Bedrock refuses, so it works without Bedrock access. Bedrock is pay per use and needs the account allowed to call it (not on the Free plan until upgraded, as of 20 Dec).
- **No keys in the repo.** No access keys, no `.env`. Local login is `aws login` (below), which keeps short-lived credentials on the laptop, outside the repo.
- **Root account MFA: still to do.** Turn it on, and don't use the root user for day-to-day work.

## Ananya's login

One-time setup, in the AWS console as the root user (then stop using root):

1. IAM, Users, **Create user**, named `ananya`.
2. Turn on console access.
3. Attach two policies directly: **`AdministratorAccess`** and **`SignInLocalDevelopmentAccess`**. The second one is what allows `aws login` from the command line.
4. Sign in as `ananya` once in the console and turn on MFA for that user as well.

Then, on the laptop:

```powershell
aws login --profile fog
aws sts get-caller-identity --profile fog
```

`aws login` opens a browser to sign in. The second command should print the account number and an ARN ending in `user/ananya`. If it does, the login works. Every other AWS command below needs `--profile fog` too.

`AdministratorAccess` is broad, and fine for a single-person hackathon account. If anyone else ever gets a login, give them something smaller.

## Deploying the backend

Done once, on 19 Dec 2026, as stack `fog-dev`. Only Ananya runs these. To redeploy after a change:

```powershell
aws login --profile fog   # only if the login has expired
cd backend
npm run check            # typecheck + 90 tests
sam validate --lint --region ap-south-1
npm run build        # bundles the coach handler, then sam build (a plain sam build fails on /coach)
sam deploy --stack-name fog-dev --region ap-south-1 --profile fog --capabilities CAPABILITY_IAM --resolve-s3 --no-confirm-changeset --no-fail-on-empty-changeset
```

`sam deploy --guided` also works, but it needs a real terminal. SAM also keeps a local `samconfig.toml` with these answers. It is gitignored, and it has no secrets. To change the allowed web addresses, add `--parameter-overrides` with `AllowedOrigins` set to a comma-separated list (`http://localhost:5173` plus the Amplify address). SAM may want that list quoted, so try it first with `--no-execute-changeset` and read the changeset before executing it.

The stack prints `ApiUrl`. Put that in `VITE_API_URL`, with no trailing slash:

- locally: a `.env.local` file in the repo root (gitignored by `*.local`), `VITE_API_URL=https://xxxx.execute-api.ap-south-1.amazonaws.com`
- on Amplify: App settings, Environment variables

After a deploy, check it by hand: `GET {ApiUrl}/corridors`, then `POST {ApiUrl}/plan` with `{"corridor":"delhi-karnal"}` and look at `source`. The refresh function can be run once from the console (Test tab) instead of waiting 3 hours.

To take everything down: `sam delete --stack-name fog-dev --region ap-south-1 --profile fog`.

## Amplify (not connected yet)

`amplify.yml` at the repo root is ready: Node 22, `npm ci`, `npm run build`, publish `dist`. To connect, in the Amplify console choose "Host web app", pick the GitHub repo and the `main` branch, and Amplify will find `amplify.yml`. Do this only once `main` builds, and add `VITE_API_URL` first.

The repo belongs to Aryan's GitHub account, so he has to let the AWS Amplify GitHub app read it (GitHub, Settings, Applications, install or configure "AWS Amplify" for this repo). Without that, Amplify can't see the repo. Once there is an Amplify address, add it to `AllowedOrigins` (see above) and redeploy.

## Could anything cost money?

Everything below is inside the free tier at hackathon traffic. These are the things to know about:

| What | Free allowance | What happens beyond it |
|---|---|---|
| API Gateway (HTTP API) | 1 million requests a month, **for the first 12 months only** | About $1 per million requests after. The 10 requests a second throttle caps the worst case at roughly 26 million requests a month, about $26. Normal use is nowhere near |
| Lambda | 1 million requests and 400 000 GB-seconds a month, always free | At 128 MB the compute allowance is about 3 million seconds. Not a worry |
| DynamoDB | 25 read and 25 write units provisioned, 25 GB, always free | We use 15 and 15. **Adding a table, or an index, adds 5 and 5 each**, so a 4th and 5th table would go over. Backups and point-in-time recovery cost money and are off. TTL deletes are free |
| CloudWatch Logs | 5 GB a month, always free | Logs are kept 7 days |
| EventBridge | The 3-hourly schedule is 8 runs a day | Negligible |
| Amplify Hosting | 12 months: 1000 build minutes, 5 GB stored, 15 GB served a month | After that, about $0.01 a build minute, $0.023 a GB stored and $0.15 a GB served. **This is the one most likely to cost something** if the game gets popular, since it serves the whole game, not just the API |
| S3 | 5 GB for 12 months | `sam deploy` makes one small bucket for the code. Pennies at most |
| Data transfer out | 100 GB a month | Not a worry |

Deliberately not used, because they are the usual surprise bills: no VPC or NAT gateway (the Lambdas aren't in a VPC), no X-Ray, no WAF, no custom domain or Route 53, no API keys or usage plans, no DynamoDB on-demand or autoscaling. Bedrock is used only by `/coach`, and has no budget alert, so keep an eye on Billing.

The Free plan's own rules (credits, and what happens at the end of the free period) are set by AWS and change. Read the plan page in the Billing console before relying on any of this.

## Open-Meteo

The forecast comes from Open-Meteo's free API, which is for non-commercial use and needs no key. The refresh runs 8 times a day, far under its limits. Data is CC BY 4.0, so the game must credit "Weather data by Open-Meteo.com" wherever it shows forecast numbers. The credit is in `CREDITS.md`.
