# ECS Starter: project plan

## How to use this file

Save it as `PLAN.md` in the root of the `ecs-starter` repo, open Claude Code there, and say:

> Read PLAN.md. Check which stage I'm on by looking at the repo, then coach me through the next unfinished step.

## Instructions for Claude Code

**Context.** I'm learning DevOps. This is my first time using ECS and Terraform. I'm building this small project to get ready for CoderCo's ECS v3 challenge (https://github.com/codercohq/ecs-v3): nine services on ECS Fargate, where I must be able to explain what I built.

**Coach me, don't do it for me.**
- Work on one stage at a time. Explain the idea briefly, give me the task, then let me write it.
- I write the Dockerfile, Terraform and GitHub Actions workflows. Review what I write and give hints first. Only write the solution if I ask.
- You can write application code (TypeScript) for me.
- When something breaks, help me find the cause: what to check, in what order, and why.
- Before moving on, check the "Done when" list and ask me the stage's questions.
- Tick off the progress list below as we go.

**Safety.**
- Never run `terraform apply`, `terraform destroy`, or any AWS command that creates, changes or deletes something without asking me first. Show me the plan output.
- Never commit secrets, `.tfvars` files containing secrets, or state files.
- Remind me to destroy the `infra` stack at the end of each session.
- Check current AWS, Terraform provider and GitHub Actions docs rather than relying on memory for versions and arguments.

## Progress

- [ ] Stage 1: App and Dockerfile (app code written; Dockerfile still to do)
- [ ] Stage 2: Terraform basics, remote state, ECR
- [ ] Stage 3: Network
- [ ] Stage 4: Load balancer, IAM and ECS service module
- [ ] Stage 5: RDS and secrets
- [ ] Stage 6: CI/CD
- [ ] Stage 7: SQS and worker
- [ ] Stage 8: Readiness test

## What I'm building

```
Internet
   |
Load balancer (public subnets, 2 AZs)
   |
API on ECS Fargate (private subnets) ---> RDS PostgreSQL (private subnets)
   |                                            ^
   v                                            |
SQS queue ---> Worker on ECS Fargate -----------+
   |
   v
Dead letter queue

Private subnets reach AWS services through VPC endpoints. No NAT gateway.
```

### Decisions already made

| Decision | Choice | Why |
|---|---|---|
| App | TypeScript, Express, Node 22 | My preferred language |
| Region | `eu-west-2` (London) | Closest to me |
| Terraform layout | Two stacks: `bootstrap` and `infra` | Destroy the expensive parts daily, keep state, images and the CI role |
| State | S3 backend with S3 native locking | No DynamoDB table needed |
| Image tags | Git commit SHA, immutable | Every deploy is traceable and can be rolled back to |
| Who deploys the app | Pipeline registers new task definition revisions; Terraform ignores that field on the service | Keeps app deploys separate from infra changes, which v3 requires |
| Rollback | ECS deployment circuit breaker | Automatic when new tasks fail to become healthy |
| Database password | Managed by RDS in Secrets Manager | Never in code or Terraform variables |

### Target repo layout

```
ecs-starter/
  app/                  API (and worker from stage 7)
  terraform/
    bootstrap/          state bucket, ECR, GitHub OIDC provider and role
    infra/              everything that gets destroyed after each session
    modules/
      ecs-service/      reusable; v3 would call this nine times
  .github/workflows/
    app.yml
    infra.yml
  PLAN.md
  README.md
```

## Before starting

- [ ] Docker, Node 22, Git, AWS CLI v2 installed
- [ ] Terraform 1.10 or later (needed for S3 native locking)
- [ ] AWS account with MFA on the root user, and a separate identity for daily work (IAM Identity Center is best)
- [ ] `aws sts get-caller-identity` works and does not show root
- [ ] AWS budget alert set up **before stage 3**

**What costs money while running:** load balancer, interface VPC endpoints (billed per endpoint, per availability zone, per hour), RDS, Fargate tasks and public IPv4 addresses. Destroy `infra` after each session. The `bootstrap` stack costs very little to keep.

---

## Stage 1: App and Dockerfile

**Learn:** multi-stage builds, layer caching, non-root containers.

**Build** `app/Dockerfile`:
1. Builder stage from `node:22-slim`: copy the package files, `npm ci`, copy `tsconfig.json` and `src`, `npm run build`.
2. Final stage from a fresh `node:22-slim`: copy the package files, `npm ci --omit=dev`, copy only `dist` from the builder, switch to the `node` user, `CMD ["node", "dist/index.js"]`.
3. `app/.dockerignore` and the repo `.gitignore` both contain `node_modules` and `dist`.

**Test:**
```bash
docker build -t ecs-starter ./app
docker run --rm -p 8080:8080 -e APP_VERSION=v1 ecs-starter
curl localhost:8080/health
curl localhost:8080/
```

**Done when:** both URLs respond, `/` shows `v1`, and the container does not run as root.

**Questions:**
1. Why use two stages?
2. Why listen on `0.0.0.0` rather than `127.0.0.1`?
3. Why copy the package files before `src`?

## Stage 2: Terraform basics, remote state, ECR

**Learn:** providers, resources, variables, outputs, state, and `init` / `plan` / `apply` / `destroy`.

**Build** `terraform/bootstrap`:
1. Warm-up: create an S3 bucket, change a tag, read the plan, destroy it.
2. State bucket with versioning, encryption and public access blocked. Create it using local state, then add the S3 backend with `use_lockfile = true` and migrate with `terraform init -migrate-state`.
3. ECR repository with immutable tags, scan on push, and a lifecycle policy that keeps the most recent images.
4. Push the stage 1 image by hand, tagged with the Git SHA.

**Watch out for:** commit `.terraform.lock.hcl`, but never `.terraform/` or `*.tfstate`. On an Apple Silicon Mac, images build as ARM64 by default. Choose `linux/amd64` or ARM64 now and use the same one in the ECS task definition.

**Done when:** state is in S3, a second `plan` shows no changes, and the image is in ECR.

**Questions:**
1. What is state for, and what goes wrong if two people apply at once?
2. Why are immutable tags safer than `latest`?

## Stage 3: Network

**Learn:** subnets, route tables, security groups, gateway and interface endpoints.

**Build** in `terraform/infra`, using a different state key from `bootstrap`:
1. VPC across two availability zones, with DNS support and DNS hostnames on.
2. Two public subnets (internet gateway route) and two private subnets (no internet route).
3. S3 gateway endpoint attached to the private route tables.
4. Interface endpoints with private DNS: `ecr.api`, `ecr.dkr`, `logs`, `secretsmanager`. Add `sqs` in stage 7.
5. Security groups that refer to each other rather than to IP ranges:

| Security group | Allows in | From |
|---|---|---|
| Load balancer | 80 | Internet |
| API tasks | 8080 | Load balancer group |
| Endpoints | 443 | Task groups |
| Database | 5432 | Task groups |

**Watch out for:** ECR stores image layers in S3, so image pulls fail without the S3 endpoint even when both ECR endpoints exist.

**Done when:** `apply` and `destroy` both work cleanly, and I can draw the network from memory.

**Questions:**
1. What makes a subnet public or private?
2. How does a private task pull its image without a NAT gateway?

## Stage 4: Load balancer, IAM and ECS service module

**Learn:** clusters, task definitions, tasks, services, target groups, execution role versus task role.

**Build:**
1. Optional but useful: deploy a sample container by hand in the console, look around, then delete it.
2. Load balancer, HTTP listener, and target group with target type `ip` and health check path `/health`.
3. ECS cluster.
4. `modules/ecs-service`: task definition, service, log group with a retention period, both IAM roles and the task security group. Inputs should include name, image, port, CPU, memory, environment, desired count, IAM permissions and an **optional** target group, because the worker won't have one.
5. Service settings: at least two tasks, minimum healthy 100%, maximum 200%, circuit breaker with rollback on.
6. Tell Terraform to ignore changes to the service's `task_definition`, since the pipeline will own it.

**Watch out for:**
- `node:22-slim` has no `curl`, so a container health check that uses it will fail. The load balancer health check is enough here.
- Lower the target group's deregistration delay from the default 300 seconds so deploys are quicker.
- If a task won't start, check in this order: stopped reason, CloudWatch logs, target group health, security groups.

**Done when:** the load balancer URL returns the version, and stopping a task by hand results in a replacement with no failed requests.

**Questions:**
1. What does the execution role do, and what does the task role do?
2. What happens, step by step, when a new version is deployed?

**HTTPS:** needs a domain name. Add an ACM certificate and redirect port 80 to 443 if I have one. Otherwise note it in the README as a known gap.

## Stage 5: RDS and secrets

**Learn:** private databases, secrets at runtime, migrations.

**Build:**
1. Small single-AZ PostgreSQL instance in the private subnets, not publicly accessible, encrypted, using `manage_master_user_password`.
2. For this learning stack only, set it up so `destroy` works: no deletion protection, skip the final snapshot.
3. App changes (Claude Code can write these): `POST /items` and `GET /items` using the `pg` library.
4. Give the API's **task role** `secretsmanager:GetSecretValue` on that one secret only.
5. Run migrations as a one-off ECS task using the same image and a different command, not when the app starts.

**Watch out for:**
- RDS rotates the managed password automatically. A password injected when the container starts eventually goes stale, so have the app fetch it when it opens a connection (`pg` accepts an async function for `password`).
- Recent RDS PostgreSQL versions require TLS by default. Include the RDS CA bundle in the image and verify the certificate rather than turning verification off.
- Keep `/health` independent of the database. Otherwise a brief database problem makes ECS replace every healthy task.

**Done when:** items survive a task restart, and no password appears in the repo, Terraform variables or logs.

**Questions:**
1. Why not run migrations when each container starts?
2. With ten tasks and a pool of ten connections each, what happens to the database?

## Stage 6: CI/CD

**Learn:** OIDC, least privilege, safe deploys.

**Build:**
1. In `bootstrap`: the GitHub OIDC provider and roles GitHub can assume, with a trust policy restricted to this repo. Use separate roles for app deploys and infra changes. Check GitHub's current docs for the exact format of the `sub` claim.
2. `app.yml`, triggered by changes in `app/`:
   - Pull request: type check, build the image, scan it, fail on serious findings.
   - Merge to `main`: build, scan, push with the Git SHA, run migrations, register a new task definition with that image and `APP_VERSION`, update the service, wait until it is stable.
3. `infra.yml`, triggered by changes in `terraform/`:
   - Pull request: `fmt -check`, `validate`, `plan`.
   - Merge to `main`: `apply` behind a manual approval.
4. Set a concurrency group so two deploys can't overlap.

**Watch out for:**
- The app deploy role needs `iam:PassRole`, limited to the two ECS roles.
- After a circuit breaker rollback the service is stable again, on the **old** version. The pipeline must check that the version it deployed is the one running, or a failed deploy will show as green.
- App deploys fail while `infra` is destroyed. That is expected.

**Done when:**
- A merged change goes live with no manual steps.
- A loop of `curl` requests during the deploy shows no errors.
- A deliberately broken version rolls back by itself and the pipeline goes red.
- There are no AWS access keys in GitHub.

**Questions:**
1. How does GitHub get into AWS without a stored key?
2. Why scan the image before pushing or deploying it?

## Stage 7: SQS and worker

**Learn:** asynchronous work, retries, dead letter queues. This is the biggest new idea in v3.

**Build:**
1. Queue and dead letter queue, with a redrive policy after a few failed attempts.
2. The `sqs` interface endpoint.
3. App changes (Claude Code can write these): the API sends a message when an item is created; a worker reads it, updates the item in the database, then deletes the message.
4. Deploy the worker by calling `modules/ecs-service` a second time with no load balancer.
5. Separate permissions: the API can only send; the worker can only receive, delete and read queue attributes.
6. Extend the pipeline to deploy only the service that changed.

**Watch out for:**
- SQS can deliver a message more than once, so processing it twice must be harmless.
- The visibility timeout must be longer than the processing time.
- On `SIGTERM`, the worker should stop polling and finish its current message.

**Done when:** creating an item leads to the worker updating it, and a deliberately bad message ends up in the dead letter queue.

**Questions:**
1. What happens if the worker crashes halfway through a message?
2. Why delete the message after the work rather than before?

## Stage 8: Readiness test

- [ ] Destroy `infra` and rebuild it with Terraform only, with no console fixes
- [ ] Deploy a change with no failed requests
- [ ] Deploy a broken version and watch it roll back
- [ ] Send a bad message and find it in the dead letter queue
- [ ] Break a security group rule, then find the fault using logs and health checks
- [ ] Explain why every resource exists, without notes
- [ ] Add a third service with the module in only a few lines of Terraform
- [ ] README covers architecture, decisions and trade-offs, pipeline, secrets, scaling, migrations and teardown

If all of these pass, I'm ready for v3.

## Moving on to v3

New in v3: ElastiCache Redis, load balancer routing to several services, nine services sharing one database, a scheduler that must not run twice, and a dashboard.

Suggested order:
1. Run it with `docker compose up --build` and follow one order all the way through.
2. Network, database, Redis and queues.
3. `api-gateway` and `order-service` only, until they work.
4. `worker`, then `inventory-service` and `payment-service`.
5. `shipping-service`, `notification-service`, `scheduler` and `dashboard-api`.
6. Pipeline that builds and deploys only what changed.

Read the live v3 README before starting, in case the requirements have changed.
