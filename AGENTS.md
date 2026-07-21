# Training Video Agent Guardrails

- Use only synthetic or sandbox data in workflows and demonstrations.
- Never store credentials, cookies, MFA secrets, or client data in `workflow.json`.
- Keep `playwright/.auth/` and `outputs/` out of Git.
- Mark irreversible steps as `risk: "high"` so the runner blocks them before browser launch.
- Keep Milestone 1 focused on validated workflow execution and screen recording only.
