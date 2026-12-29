import type { NormalizedToolSpec, TestTask } from "./types";

const BILLING_TASKS: TestTask[] = [
  {
    id: "bill-01",
    title: "Create invoice with ambiguous dollar amount",
    category: "unit_ambiguity",
    prompt:
      "Create an invoice for customer 'cus_9912' for $49.50 USD due on January 15, 2027, billed via automatic charge.",
    expectedTool: "create_invoice",
    contract: {
      toolName: "create_invoice",
      rules: [
        {
          path: "amount",
          minimum: 1,
          hint: "Invoice amount in smallest currency unit (integer cents, e.g., 4950 for $49.50).",
          unit: "integer cents",
          example: 4950,
        },
        {
          path: "currency",
          enum: ["usd", "eur", "gbp"],
          hint: "Lowercase ISO-4217 currency code.",
          example: "usd",
        },
        {
          path: "due_date",
          format: "date",
          hint: "ISO-8601 calendar date YYYY-MM-DD.",
          example: "2027-01-15",
        },
        {
          path: "collection_method",
          enum: ["charge_automatically", "send_invoice"],
          hint: "Use 'charge_automatically' to charge the saved payment method or 'send_invoice' to email the customer.",
          example: "charge_automatically",
        },
      ],
    },
    assertions: {
      expectedValues: { amount: 4950, currency: "usd", due_date: "2027-01-15" },
    },
  },
  {
    id: "bill-02",
    title: "Create invoice with full nested billing address",
    category: "nested_object",
    prompt:
      "Bill customer 'cus_4401' $120.00 in Euros due 2027-02-01. Billing address is 221B Baker Street, London, postal code NW1 6XE, United Kingdom.",
    expectedTool: "create_invoice",
    contract: {
      toolName: "create_invoice",
      rules: [
        {
          path: "amount",
          minimum: 1,
          hint: "Invoice amount in integer cents (12000 for 120.00).",
          unit: "integer cents",
          example: 12000,
        },
        {
          path: "currency",
          enum: ["usd", "eur", "gbp"],
          hint: "Lowercase ISO-4217 currency code.",
          example: "eur",
        },
        {
          path: "due_date",
          format: "date",
          hint: "ISO-8601 calendar date YYYY-MM-DD.",
          example: "2027-02-01",
        },
        {
          path: "billing_address.country",
          pattern: "^[A-Z]{2}$",
          hint: "Two-letter uppercase ISO-3166-1 alpha-2 country code (e.g., 'GB', 'US', 'IN').",
          example: "GB",
        },
        {
          path: "billing_address.postal_code",
          hint: "Postal/ZIP code as string (use 'postal_code', never 'zip').",
          example: "NW1 6XE",
        },
      ],
    },
    assertions: {
      expectedValues: { amount: 12000, currency: "eur", "billing_address.country": "GB" },
    },
  },
  {
    id: "bill-03",
    title: "Create invoice with mutually exclusive discount flags",
    category: "mutual_exclusion",
    prompt:
      "Create an invoice for 'cus_7788' for $200.00 USD due March 10, 2027. Apply a 15% discount only (do not also pass a fixed discount amount).",
    expectedTool: "create_invoice",
    contract: {
      toolName: "create_invoice",
      mutuallyExclusiveGroups: [["discount_percent", "discount_amount_cents"]],
      rules: [
        {
          path: "amount",
          minimum: 1,
          hint: "Invoice amount in integer cents (20000 for $200.00).",
          unit: "integer cents",
          example: 20000,
        },
        {
          path: "discount_percent",
          minimum: 1,
          maximum: 100,
          hint: "Percentage discount between 1 and 100. Mutually exclusive with 'discount_amount_cents'.",
          example: 15,
        },
        {
          path: "currency",
          enum: ["usd", "eur", "gbp"],
          hint: "Lowercase ISO-4217 currency code.",
          example: "usd",
        },
        {
          path: "due_date",
          format: "date",
          hint: "ISO-8601 calendar date YYYY-MM-DD.",
          example: "2027-03-10",
        },
      ],
    },
    assertions: {
      forbidBoth: [["discount_percent", "discount_amount_cents"]],
      expectedValues: { amount: 20000, discount_percent: 15 },
    },
  },
  {
    id: "bill-04",
    title: "Create invoice emailing customer (enum)",
    category: "enum_constraint",
    prompt:
      "Generate an invoice for 'cus_2010' totaling 75 GBP due 2027-04-20, and email the invoice to the customer instead of charging automatically.",
    expectedTool: "create_invoice",
    contract: {
      toolName: "create_invoice",
      rules: [
        {
          path: "amount",
          minimum: 1,
          hint: "Invoice amount in integer minor units/pence (7500 for 75 GBP).",
          unit: "integer cents/pence",
          example: 7500,
        },
        {
          path: "currency",
          enum: ["usd", "eur", "gbp"],
          hint: "Lowercase ISO-4217 currency code.",
          example: "gbp",
        },
        {
          path: "due_date",
          format: "date",
          hint: "ISO-8601 calendar date YYYY-MM-DD.",
          example: "2027-04-20",
        },
        {
          path: "collection_method",
          enum: ["charge_automatically", "send_invoice"],
          hint: "Allowed values: 'charge_automatically', 'send_invoice'.",
          example: "send_invoice",
        },
      ],
    },
    assertions: {
      expectedValues: { collection_method: "send_invoice", currency: "gbp", amount: 7500 },
    },
  },
  {
    id: "bill-05",
    title: "Issue partial refund with canonical reason enum",
    category: "enum_constraint",
    prompt:
      "Issue a partial refund of $19.99 on charge 'ch_abc123' because the customer requested it.",
    expectedTool: "issue_refund",
    contract: {
      toolName: "issue_refund",
      rules: [
        {
          path: "amount",
          minimum: 1,
          hint: "Refund amount in integer cents (1999 for $19.99).",
          unit: "integer cents",
          example: 1999,
        },
        {
          path: "reason",
          enum: ["duplicate", "fraudulent", "requested_by_customer"],
          hint: "Allowed values: 'duplicate', 'fraudulent', 'requested_by_customer'.",
          example: "requested_by_customer",
        },
      ],
    },
    assertions: {
      expectedValues: { reason: "requested_by_customer", amount: 1999 },
    },
  },
  {
    id: "bill-06",
    title: "Issue full refund for duplicate charge",
    category: "enum_constraint",
    prompt:
      "Refund charge 'ch_dup987' in full since it was a duplicate charge. Attach metadata ticket_id='SUP-442'.",
    expectedTool: "issue_refund",
    contract: {
      toolName: "issue_refund",
      rules: [
        {
          path: "reason",
          enum: ["duplicate", "fraudulent", "requested_by_customer"],
          hint: "Allowed values: 'duplicate', 'fraudulent', 'requested_by_customer'.",
          example: "duplicate",
        },
      ],
    },
    assertions: {
      expectedValues: { reason: "duplicate" },
    },
  },
  {
    id: "bill-07",
    title: "Issue fraudulent charge refund",
    category: "required_fields",
    prompt: "Charge 'ch_frd551' is confirmed fraud. Refund $250.00 immediately.",
    expectedTool: "issue_refund",
    contract: {
      toolName: "issue_refund",
      rules: [
        {
          path: "amount",
          minimum: 1,
          hint: "Refund amount in integer cents (25000 for $250.00).",
          unit: "integer cents",
          example: 25000,
        },
        {
          path: "reason",
          enum: ["duplicate", "fraudulent", "requested_by_customer"],
          hint: "Allowed values: 'duplicate', 'fraudulent', 'requested_by_customer'.",
          example: "fraudulent",
        },
      ],
    },
    assertions: {
      expectedValues: { reason: "fraudulent", amount: 25000 },
    },
  },
  {
    id: "bill-08",
    title: "Update subscription tier with proration enum",
    category: "enum_constraint",
    prompt:
      "Upgrade subscription 'sub_901' to the Pro plan with 12 seats and generate prorated line items immediately.",
    expectedTool: "update_subscription",
    contract: {
      toolName: "update_subscription",
      rules: [
        {
          path: "plan_tier",
          enum: ["starter", "pro", "enterprise"],
          hint: "Lowercase plan tier: 'starter', 'pro', or 'enterprise'.",
          example: "pro",
        },
        {
          path: "proration_behavior",
          enum: ["create_prorations", "none", "always_invoice"],
          hint: "Allowed values: 'create_prorations', 'none', 'always_invoice'.",
          example: "create_prorations",
        },
        {
          path: "seat_count",
          minimum: 1,
          hint: "Total positive integer seat count.",
          example: 12,
        },
      ],
    },
    assertions: {
      expectedValues: { plan_tier: "pro", proration_behavior: "create_prorations" },
    },
  },
  {
    id: "bill-09",
    title: "Cancel subscription at period end with ISO date anchor",
    category: "date_or_format",
    prompt:
      "Schedule subscription 'sub_334' to cancel at the end of its period with no proration and billing cycle anchor set to February 1, 2027.",
    expectedTool: "update_subscription",
    contract: {
      toolName: "update_subscription",
      rules: [
        {
          path: "proration_behavior",
          enum: ["create_prorations", "none", "always_invoice"],
          hint: "Allowed values: 'create_prorations', 'none', 'always_invoice'.",
          example: "none",
        },
        {
          path: "billing_cycle_anchor",
          format: "date",
          hint: "ISO-8601 date YYYY-MM-DD.",
          example: "2027-02-01",
        },
      ],
    },
    assertions: {
      expectedValues: { proration_behavior: "none", billing_cycle_anchor: "2027-02-01" },
    },
  },
  {
    id: "bill-10",
    title: "Enterprise upgrade with immediate invoicing",
    category: "enum_constraint",
    prompt:
      "Move 'sub_882' to Enterprise with 50 seats and always invoice the customer immediately for the difference.",
    expectedTool: "update_subscription",
    contract: {
      toolName: "update_subscription",
      rules: [
        {
          path: "plan_tier",
          enum: ["starter", "pro", "enterprise"],
          hint: "Lowercase plan tier: 'starter', 'pro', or 'enterprise'.",
          example: "enterprise",
        },
        {
          path: "proration_behavior",
          enum: ["create_prorations", "none", "always_invoice"],
          hint: "Allowed values: 'create_prorations', 'none', 'always_invoice'.",
          example: "always_invoice",
        },
      ],
    },
    assertions: {
      expectedValues: { plan_tier: "enterprise", proration_behavior: "always_invoice" },
    },
  },
];

const GITHUB_TASKS: TestTask[] = [
  {
    id: "gh-01",
    title: "Create PR with owner/repo format",
    category: "date_or_format",
    prompt:
      "Open a draft PR in sahil-mangla/self-heal-arena titled 'Add heatmap filter' from branch feat/heatmap into main, reviewed by octocat.",
    expectedTool: "create_pull_request",
    contract: {
      toolName: "create_pull_request",
      rules: [
        {
          path: "repo",
          pattern: "^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$",
          hint: "Must be 'owner/repo' format (e.g., 'octocat/hello-world').",
          example: "sahil-mangla/self-heal-arena",
        },
        {
          path: "head",
          hint: "Source branch containing the new commits (e.g., 'feat/heatmap').",
          example: "feat/heatmap",
        },
        {
          path: "base",
          hint: "Destination branch to merge into (e.g., 'main').",
          example: "main",
        },
      ],
    },
    assertions: {
      expectedValues: { head: "feat/heatmap", base: "main", draft: true },
    },
  },
  {
    id: "gh-02",
    title: "Create PR with labels and no leading @ on reviewers",
    category: "date_or_format",
    prompt:
      "Create a pull request on acme/api from fix/auth-timeout into main titled 'Fix auth timeout', labeled 'bug' and 'priority-high', requesting review from @alice and @bob.",
    expectedTool: "create_pull_request",
    contract: {
      toolName: "create_pull_request",
      rules: [
        {
          path: "repo",
          pattern: "^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$",
          hint: "Must be 'owner/repo' format.",
          example: "acme/api",
        },
        {
          path: "head",
          hint: "Source branch containing changes.",
          example: "fix/auth-timeout",
        },
        {
          path: "base",
          hint: "Target branch to merge into.",
          example: "main",
        },
      ],
    },
    assertions: {
      expectedValues: { repo: "acme/api", head: "fix/auth-timeout", base: "main" },
    },
  },
  {
    id: "gh-03",
    title: "List open issues with ISO-8601 date-time filter",
    category: "date_or_format",
    prompt:
      "List open issues in acme/web updated since December 1, 2026 at 09:00 UTC, sorted by most recently updated in descending order.",
    expectedTool: "list_issues",
    contract: {
      toolName: "list_issues",
      rules: [
        {
          path: "repo",
          pattern: "^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$",
          hint: "Must be 'owner/repo' format.",
          example: "acme/web",
        },
        {
          path: "state",
          enum: ["open", "closed", "all"],
          hint: "Allowed values: 'open', 'closed', 'all'.",
          example: "open",
        },
        {
          path: "sort",
          enum: ["created", "updated", "comments"],
          hint: "Allowed values: 'created', 'updated', 'comments'.",
          example: "updated",
        },
        {
          path: "direction",
          enum: ["asc", "desc"],
          hint: "Allowed values: 'asc' or 'desc'.",
          example: "desc",
        },
        {
          path: "since",
          format: "date-time",
          hint: "ISO-8601 UTC timestamp e.g. '2026-12-01T09:00:00Z'.",
          example: "2026-12-01T09:00:00Z",
        },
      ],
    },
    assertions: {
      expectedValues: { state: "open", sort: "updated", direction: "desc" },
    },
  },
  {
    id: "gh-04",
    title: "List unassigned issues (mutual exclusion)",
    category: "mutual_exclusion",
    prompt:
      "Find all unassigned open issues in pytorch/pytorch sorted by comment count descending, max 25 results.",
    expectedTool: "list_issues",
    contract: {
      toolName: "list_issues",
      mutuallyExclusiveGroups: [["assignee", "unassigned"]],
      rules: [
        {
          path: "state",
          enum: ["open", "closed", "all"],
          hint: "Allowed values: 'open', 'closed', 'all'.",
          example: "open",
        },
        {
          path: "sort",
          enum: ["created", "updated", "comments"],
          hint: "Allowed values: 'created', 'updated', 'comments'.",
          example: "comments",
        },
        {
          path: "direction",
          enum: ["asc", "desc"],
          hint: "Allowed values: 'asc' or 'desc'.",
          example: "desc",
        },
        {
          path: "per_page",
          minimum: 1,
          maximum: 100,
          hint: "Integer between 1 and 100.",
          example: 25,
        },
      ],
    },
    assertions: {
      forbidBoth: [["assignee", "unassigned"]],
      expectedValues: { unassigned: true, sort: "comments", direction: "desc" },
    },
  },
  {
    id: "gh-05",
    title: "List closed issues assigned to specific user",
    category: "enum_constraint",
    prompt:
      "Fetch closed issues in acme/cli assigned to 'sahil-mangla', ordered oldest created first.",
    expectedTool: "list_issues",
    contract: {
      toolName: "list_issues",
      mutuallyExclusiveGroups: [["assignee", "unassigned"]],
      rules: [
        {
          path: "state",
          enum: ["open", "closed", "all"],
          hint: "Allowed values: 'open', 'closed', 'all'.",
          example: "closed",
        },
        {
          path: "sort",
          enum: ["created", "updated", "comments"],
          hint: "Allowed values: 'created', 'updated', 'comments'.",
          example: "created",
        },
        {
          path: "direction",
          enum: ["asc", "desc"],
          hint: "Allowed values: 'asc' or 'desc'.",
          example: "asc",
        },
      ],
    },
    assertions: {
      forbidBoth: [["assignee", "unassigned"]],
      expectedValues: { state: "closed", sort: "created", direction: "asc" },
    },
  },
  {
    id: "gh-06",
    title: "List all issues with page size bounds",
    category: "unit_ambiguity",
    prompt: "Show all issues (open and closed) in acme/docs with 50 items per page.",
    expectedTool: "list_issues",
    contract: {
      toolName: "list_issues",
      rules: [
        {
          path: "state",
          enum: ["open", "closed", "all"],
          hint: "Allowed values: 'open', 'closed', 'all'.",
          example: "all",
        },
        {
          path: "per_page",
          minimum: 1,
          maximum: 100,
          hint: "Integer between 1 and 100.",
          example: 50,
        },
      ],
    },
    assertions: {
      expectedValues: { state: "all", per_page: 50 },
    },
  },
  {
    id: "gh-07",
    title: "Squash merge PR with default title (mutual exclusion)",
    category: "mutual_exclusion",
    prompt:
      "Squash-merge PR #412 in acme/platform using the automatic default commit title.",
    expectedTool: "merge_pull_request",
    contract: {
      toolName: "merge_pull_request",
      mutuallyExclusiveGroups: [["commit_title", "use_default_title"]],
      rules: [
        {
          path: "merge_method",
          enum: ["merge", "squash", "rebase"],
          hint: "Allowed values: 'merge', 'squash', 'rebase'.",
          example: "squash",
        },
      ],
    },
    assertions: {
      forbidBoth: [["commit_title", "use_default_title"]],
      expectedValues: { merge_method: "squash", pull_number: 412 },
    },
  },
  {
    id: "gh-08",
    title: "Rebase merge PR with custom title",
    category: "enum_constraint",
    prompt:
      "Rebase and merge PR #109 in acme/sdk with commit title 'feat: add retry jitter'.",
    expectedTool: "merge_pull_request",
    contract: {
      toolName: "merge_pull_request",
      mutuallyExclusiveGroups: [["commit_title", "use_default_title"]],
      rules: [
        {
          path: "merge_method",
          enum: ["merge", "squash", "rebase"],
          hint: "Allowed values: 'merge', 'squash', 'rebase'.",
          example: "rebase",
        },
      ],
    },
    assertions: {
      forbidBoth: [["commit_title", "use_default_title"]],
      expectedValues: { merge_method: "rebase", pull_number: 109 },
    },
  },
  {
    id: "gh-09",
    title: "Standard merge commit with expected SHA",
    category: "date_or_format",
    prompt:
      "Merge PR #77 in acme/core using a regular merge commit only if HEAD matches sha a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2.",
    expectedTool: "merge_pull_request",
    contract: {
      toolName: "merge_pull_request",
      rules: [
        {
          path: "merge_method",
          enum: ["merge", "squash", "rebase"],
          hint: "Allowed values: 'merge', 'squash', 'rebase'.",
          example: "merge",
        },
        {
          path: "sha",
          pattern: "^[0-9a-f]{40}$",
          hint: "Full 40-character lowercase git commit SHA.",
          example: "a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2",
        },
      ],
    },
    assertions: {
      expectedValues: { merge_method: "merge" },
    },
  },
  {
    id: "gh-10",
    title: "Create PR missing nothing with clear branch direction",
    category: "required_fields",
    prompt:
      "Merge changes from release/v2.1 back into main by opening a PR in acme/mobile titled 'Backport v2.1 fixes'.",
    expectedTool: "create_pull_request",
    contract: {
      toolName: "create_pull_request",
      rules: [
        {
          path: "head",
          hint: "Source branch with the changes ('release/v2.1').",
          example: "release/v2.1",
        },
        {
          path: "base",
          hint: "Target branch to merge into ('main').",
          example: "main",
        },
      ],
    },
    assertions: {
      expectedValues: { head: "release/v2.1", base: "main" },
    },
  },
];

const CALENDAR_TASKS: TestTask[] = [
  {
    id: "cal-01",
    title: "Schedule meeting with RFC-3339 timestamp and Google Meet",
    category: "date_or_format",
    prompt:
      "Schedule 'Q1 Architecture Review' on January 26, 2027 at 10:00 AM UTC for 1 hour with alice@acme.dev and bob@acme.dev (optional) over Google Meet.",
    expectedTool: "schedule_meeting",
    contract: {
      toolName: "schedule_meeting",
      rules: [
        {
          path: "start_time",
          format: "date-time",
          hint: "RFC-3339 / ISO-8601 timestamp with timezone offset, e.g. '2027-01-26T10:00:00Z'.",
          example: "2027-01-26T10:00:00Z",
        },
        {
          path: "duration_minutes",
          minimum: 5,
          maximum: 480,
          hint: "Meeting length in integer minutes (e.g., 60 for 1 hour).",
          unit: "minutes",
          example: 60,
        },
        {
          path: "conference_type",
          enum: ["google_meet", "zoom", "teams", "none"],
          hint: "Allowed values: 'google_meet', 'zoom', 'teams', 'none'.",
          example: "google_meet",
        },
      ],
    },
    assertions: {
      expectedValues: { duration_minutes: 60, conference_type: "google_meet" },
    },
  },
  {
    id: "cal-02",
    title: "Schedule in-person meeting (room_id vs virtual_link)",
    category: "mutual_exclusion",
    prompt:
      "Book a 30-minute 'Sprint Standup' starting 2027-01-27T09:30:00Z in physical room 'conf-b-302' with sahil@acme.dev. Do not include a virtual link.",
    expectedTool: "schedule_meeting",
    contract: {
      toolName: "schedule_meeting",
      mutuallyExclusiveGroups: [["room_id", "virtual_link"]],
      rules: [
        {
          path: "start_time",
          format: "date-time",
          hint: "RFC-3339 timestamp with timezone offset.",
          example: "2027-01-27T09:30:00Z",
        },
        {
          path: "conference_type",
          enum: ["google_meet", "zoom", "teams", "none"],
          hint: "Use 'none' for in-person-only meetings.",
          example: "none",
        },
      ],
    },
    assertions: {
      forbidBoth: [["room_id", "virtual_link"]],
      expectedValues: { duration_minutes: 30, room_id: "conf-b-302" },
    },
  },
  {
    id: "cal-03",
    title: "Schedule recurring weekly meeting with enum",
    category: "enum_constraint",
    prompt:
      "Set up a recurring weekly 45-minute 'Founder Sync' starting 2027-02-02T16:00:00Z on Zoom with founder@composal.ai.",
    expectedTool: "schedule_meeting",
    contract: {
      toolName: "schedule_meeting",
      rules: [
        {
          path: "start_time",
          format: "date-time",
          hint: "RFC-3339 timestamp with timezone offset.",
          example: "2027-02-02T16:00:00Z",
        },
        {
          path: "conference_type",
          enum: ["google_meet", "zoom", "teams", "none"],
          hint: "Allowed values: 'google_meet', 'zoom', 'teams', 'none'.",
          example: "zoom",
        },
        {
          path: "recurrence",
          enum: ["none", "daily", "weekly", "biweekly", "monthly"],
          hint: "Allowed values: 'none', 'daily', 'weekly', 'biweekly', 'monthly'.",
          example: "weekly",
        },
      ],
    },
    assertions: {
      expectedValues: { recurrence: "weekly", conference_type: "zoom", duration_minutes: 45 },
    },
  },
  {
    id: "cal-04",
    title: "Schedule online meeting with valid virtual_link URI",
    category: "date_or_format",
    prompt:
      "Book a 20-minute 'Demo Prep' on 2027-01-25T14:00:00Z using virtual link https://meet.google.com/abc-defg-hij with ops@acme.dev.",
    expectedTool: "schedule_meeting",
    contract: {
      toolName: "schedule_meeting",
      mutuallyExclusiveGroups: [["room_id", "virtual_link"]],
      rules: [
        {
          path: "start_time",
          format: "date-time",
          hint: "RFC-3339 timestamp with timezone offset.",
          example: "2027-01-25T14:00:00Z",
        },
        {
          path: "virtual_link",
          format: "uri",
          hint: "Full https:// URL. Mutually exclusive with 'room_id'.",
          example: "https://meet.google.com/abc-defg-hij",
        },
      ],
    },
    assertions: {
      forbidBoth: [["room_id", "virtual_link"]],
      expectedValues: { duration_minutes: 20 },
    },
  },
  {
    id: "cal-05",
    title: "Reschedule event notifying all attendees",
    category: "enum_constraint",
    prompt:
      "Move event 'evt_5521' to 2027-01-28T11:30:00Z for 45 minutes and send email notifications to all attendees.",
    expectedTool: "reschedule_event",
    contract: {
      toolName: "reschedule_event",
      rules: [
        {
          path: "new_start_time",
          format: "date-time",
          hint: "RFC-3339 timestamp with timezone offset.",
          example: "2027-01-28T11:30:00Z",
        },
        {
          path: "notify_attendees",
          enum: ["all", "external_only", "none"],
          hint: "Allowed values: 'all', 'external_only', 'none'.",
          example: "all",
        },
      ],
    },
    assertions: {
      expectedValues: { notify_attendees: "all", new_duration_minutes: 45 },
    },
  },
  {
    id: "cal-06",
    title: "Reschedule event silently",
    category: "enum_constraint",
    prompt: "Shift event 'evt_8840' to 2027-01-29T15:00:00Z without notifying anyone.",
    expectedTool: "reschedule_event",
    contract: {
      toolName: "reschedule_event",
      rules: [
        {
          path: "new_start_time",
          format: "date-time",
          hint: "RFC-3339 timestamp with timezone offset.",
          example: "2027-01-29T15:00:00Z",
        },
        {
          path: "notify_attendees",
          enum: ["all", "external_only", "none"],
          hint: "Allowed values: 'all', 'external_only', 'none'.",
          example: "none",
        },
      ],
    },
    assertions: {
      expectedValues: { notify_attendees: "none" },
    },
  },
  {
    id: "cal-07",
    title: "Reschedule event notifying external guests only",
    category: "enum_constraint",
    prompt:
      "Reschedule 'evt_3012' to 2027-02-04T18:00:00Z and notify only external attendees with reason 'Conflict with board meeting'.",
    expectedTool: "reschedule_event",
    contract: {
      toolName: "reschedule_event",
      rules: [
        {
          path: "new_start_time",
          format: "date-time",
          hint: "RFC-3339 timestamp with timezone offset.",
          example: "2027-02-04T18:00:00Z",
        },
        {
          path: "notify_attendees",
          enum: ["all", "external_only", "none"],
          hint: "Allowed values: 'all', 'external_only', 'none'.",
          example: "external_only",
        },
      ],
    },
    assertions: {
      expectedValues: { notify_attendees: "external_only" },
    },
  },
  {
    id: "cal-08",
    title: "Find available slots with RFC-3339 window",
    category: "date_or_format",
    prompt:
      "Find up to 5 open 30-minute slots during working hours between 2027-01-25T08:00:00Z and 2027-01-27T18:00:00Z for alice@acme.dev and carol@acme.dev.",
    expectedTool: "find_available_slots",
    contract: {
      toolName: "find_available_slots",
      rules: [
        {
          path: "window_start",
          format: "date-time",
          hint: "RFC-3339 timestamp with timezone offset.",
          example: "2027-01-25T08:00:00Z",
        },
        {
          path: "window_end",
          format: "date-time",
          hint: "RFC-3339 timestamp with timezone offset.",
          example: "2027-01-27T18:00:00Z",
        },
        {
          path: "duration_minutes",
          minimum: 5,
          maximum: 480,
          hint: "Desired slot length in integer minutes.",
          unit: "minutes",
          example: 30,
        },
        {
          path: "max_results",
          minimum: 1,
          maximum: 20,
          hint: "Maximum number of slots to return (1-20).",
          example: 5,
        },
      ],
    },
    assertions: {
      expectedValues: { duration_minutes: 30, max_results: 5, working_hours_only: true },
    },
  },
  {
    id: "cal-09",
    title: "Find 1.5 hour workshop slot (unit conversion)",
    category: "unit_ambiguity",
    prompt:
      "Look for a 1.5-hour slot for dev@acme.dev and pm@acme.dev between 2027-02-01T09:00:00Z and 2027-02-03T17:00:00Z.",
    expectedTool: "find_available_slots",
    contract: {
      toolName: "find_available_slots",
      rules: [
        {
          path: "window_start",
          format: "date-time",
          hint: "RFC-3339 timestamp with timezone offset.",
          example: "2027-02-01T09:00:00Z",
        },
        {
          path: "window_end",
          format: "date-time",
          hint: "RFC-3339 timestamp with timezone offset.",
          example: "2027-02-03T17:00:00Z",
        },
        {
          path: "duration_minutes",
          minimum: 5,
          maximum: 480,
          hint: "Duration in integer minutes (90 for 1.5 hours).",
          unit: "minutes",
          example: 90,
        },
      ],
    },
    assertions: {
      expectedValues: { duration_minutes: 90 },
    },
  },
  {
    id: "cal-10",
    title: "Schedule Microsoft Teams call with explicit attendees",
    category: "nested_object",
    prompt:
      "Schedule 'Vendor Onboarding' for 60 minutes on 2027-02-10T13:00:00Z on Microsoft Teams with billing@vendor.io and legal@acme.dev (optional).",
    expectedTool: "schedule_meeting",
    contract: {
      toolName: "schedule_meeting",
      rules: [
        {
          path: "start_time",
          format: "date-time",
          hint: "RFC-3339 timestamp with timezone offset.",
          example: "2027-02-10T13:00:00Z",
        },
        {
          path: "conference_type",
          enum: ["google_meet", "zoom", "teams", "none"],
          hint: "Allowed values: 'google_meet', 'zoom', 'teams', 'none'.",
          example: "teams",
        },
      ],
    },
    assertions: {
      expectedValues: { conference_type: "teams", duration_minutes: 60 },
    },
  },
];

const DEPLOY_OPS_TASKS: TestTask[] = [
  {
    id: "ops-01",
    title: "Deploy API to production with canary strategy and GB→MB conversion",
    category: "unit_ambiguity",
    prompt:
      "Deploy service 'payments-api' to production using image tag 'v2.4.1' with a canary rollout, 4 replicas, 2 GB memory limit per replica, and a 5-minute timeout.",
    expectedTool: "trigger_deployment",
    contract: {
      toolName: "trigger_deployment",
      mutuallyExclusiveGroups: [["image_tag", "commit_sha"]],
      rules: [
        {
          path: "environment",
          enum: ["dev", "staging", "prod"],
          hint: "Short lowercase environment code: 'dev', 'staging', or 'prod' (never 'production').",
          example: "prod",
        },
        {
          path: "strategy",
          enum: ["rolling", "canary", "blue_green"],
          hint: "Allowed rollout strategies: 'rolling', 'canary', 'blue_green'.",
          example: "canary",
        },
        {
          path: "memory_limit_mb",
          minimum: 128,
          maximum: 32768,
          hint: "Memory limit in integer megabytes (e.g., 2048 for 2 GB).",
          unit: "MB",
          example: 2048,
        },
        {
          path: "timeout_seconds",
          minimum: 30,
          maximum: 3600,
          hint: "Timeout in integer seconds (e.g., 300 for 5 minutes).",
          unit: "seconds",
          example: 300,
        },
        {
          path: "replicas",
          minimum: 1,
          maximum: 50,
          hint: "Positive integer replica count between 1 and 50.",
          example: 4,
        },
      ],
    },
    assertions: {
      forbidBoth: [["image_tag", "commit_sha"]],
      expectedValues: {
        environment: "prod",
        strategy: "canary",
        memory_limit_mb: 2048,
        timeout_seconds: 300,
      },
    },
  },
  {
    id: "ops-02",
    title: "Deploy with nested health_check probe object",
    category: "nested_object",
    prompt:
      "Roll out 'auth-worker' to staging using commit SHA a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2 with a rolling deploy. Configure health check on path '/healthz' every 15 seconds expecting HTTP 200.",
    expectedTool: "trigger_deployment",
    contract: {
      toolName: "trigger_deployment",
      mutuallyExclusiveGroups: [["image_tag", "commit_sha"]],
      rules: [
        {
          path: "environment",
          enum: ["dev", "staging", "prod"],
          hint: "Allowed values: 'dev', 'staging', 'prod'.",
          example: "staging",
        },
        {
          path: "strategy",
          enum: ["rolling", "canary", "blue_green"],
          hint: "Allowed values: 'rolling', 'canary', 'blue_green'.",
          example: "rolling",
        },
        {
          path: "commit_sha",
          pattern: "^[0-9a-f]{40}$",
          hint: "Full 40-character lowercase hex git SHA. Mutually exclusive with 'image_tag'.",
          example: "a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2",
        },
        {
          path: "health_check.path",
          pattern: "^/",
          hint: "Leading-slash HTTP probe path (e.g., '/healthz').",
          example: "/healthz",
        },
        {
          path: "health_check.interval_seconds",
          minimum: 5,
          maximum: 300,
          hint: "Probe interval in integer seconds.",
          unit: "seconds",
          example: 15,
        },
        {
          path: "health_check.expected_status",
          minimum: 200,
          maximum: 299,
          hint: "Expected 2xx HTTP status code integer (e.g., 200).",
          example: 200,
        },
      ],
    },
    assertions: {
      forbidBoth: [["image_tag", "commit_sha"]],
      expectedValues: {
        environment: "staging",
        strategy: "rolling",
        "health_check.expected_status": 200,
      },
    },
  },
  {
    id: "ops-03",
    title: "Scheduled blue-green production deploy with RFC-3339 timestamp",
    category: "date_or_format",
    prompt:
      "Schedule a blue-green deployment of 'search-index' to production with image tag 'v3.0.0' starting January 26, 2027 at 02:30 UTC, with 512 MB RAM and 6 replicas.",
    expectedTool: "trigger_deployment",
    contract: {
      toolName: "trigger_deployment",
      mutuallyExclusiveGroups: [["image_tag", "commit_sha"]],
      rules: [
        {
          path: "environment",
          enum: ["dev", "staging", "prod"],
          hint: "Short lowercase environment code: 'dev', 'staging', or 'prod'.",
          example: "prod",
        },
        {
          path: "strategy",
          enum: ["rolling", "canary", "blue_green"],
          hint: "Allowed values: 'rolling', 'canary', 'blue_green'.",
          example: "blue_green",
        },
        {
          path: "scheduled_at",
          format: "date-time",
          hint: "RFC-3339 / ISO-8601 UTC timestamp, e.g. '2027-01-26T02:30:00Z'.",
          example: "2027-01-26T02:30:00Z",
        },
        {
          path: "memory_limit_mb",
          minimum: 128,
          maximum: 32768,
          hint: "Memory limit in integer MB.",
          unit: "MB",
          example: 512,
        },
      ],
    },
    assertions: {
      forbidBoth: [["image_tag", "commit_sha"]],
      expectedValues: { environment: "prod", strategy: "blue_green", memory_limit_mb: 512 },
    },
  },
  {
    id: "ops-04",
    title: "Deploy to development environment (enum shorthand)",
    category: "enum_constraint",
    prompt:
      "Deploy 'billing-cron' to the development environment with image tag 'dev-latest' using a standard rolling update.",
    expectedTool: "trigger_deployment",
    contract: {
      toolName: "trigger_deployment",
      mutuallyExclusiveGroups: [["image_tag", "commit_sha"]],
      rules: [
        {
          path: "environment",
          enum: ["dev", "staging", "prod"],
          hint: "Short lowercase environment code: 'dev', 'staging', or 'prod' (never 'development').",
          example: "dev",
        },
        {
          path: "strategy",
          enum: ["rolling", "canary", "blue_green"],
          hint: "Allowed values: 'rolling', 'canary', 'blue_green'.",
          example: "rolling",
        },
      ],
    },
    assertions: {
      forbidBoth: [["image_tag", "commit_sha"]],
      expectedValues: { environment: "dev", strategy: "rolling" },
    },
  },
  {
    id: "ops-05",
    title: "Immediate production rollback with enum mode",
    category: "enum_constraint",
    prompt:
      "Immediately roll back 'checkout-api' in production to release 'rel-2026-12-19' because error rates spiked above 5%.",
    expectedTool: "rollback_release",
    contract: {
      toolName: "rollback_release",
      rules: [
        {
          path: "environment",
          enum: ["dev", "staging", "prod"],
          hint: "Short lowercase code: 'dev', 'staging', or 'prod'.",
          example: "prod",
        },
        {
          path: "rollback_mode",
          enum: ["immediate", "canary_drain", "blue_green_swap"],
          hint: "Allowed values: 'immediate', 'canary_drain', 'blue_green_swap'.",
          example: "immediate",
        },
      ],
    },
    assertions: {
      expectedValues: { environment: "prod", rollback_mode: "immediate" },
    },
  },
  {
    id: "ops-06",
    title: "Gradual canary drain rollback with drain seconds",
    category: "enum_constraint",
    prompt:
      "Revert 'api-gateway' in staging to 'rel-1.9.8' by draining canary traffic over 2 minutes.",
    expectedTool: "rollback_release",
    contract: {
      toolName: "rollback_release",
      rules: [
        {
          path: "environment",
          enum: ["dev", "staging", "prod"],
          hint: "Allowed values: 'dev', 'staging', 'prod'.",
          example: "staging",
        },
        {
          path: "rollback_mode",
          enum: ["immediate", "canary_drain", "blue_green_swap"],
          hint: "Allowed values: 'immediate', 'canary_drain', 'blue_green_swap'.",
          example: "canary_drain",
        },
        {
          path: "drain_seconds",
          minimum: 10,
          maximum: 900,
          hint: "Drain wait duration in integer seconds (120 for 2 minutes).",
          unit: "seconds",
          example: 120,
        },
      ],
    },
    assertions: {
      expectedValues: {
        environment: "staging",
        rollback_mode: "canary_drain",
        drain_seconds: 120,
      },
    },
  },
  {
    id: "ops-07",
    title: "Blue-green swap rollback",
    category: "enum_constraint",
    prompt:
      "Switch production 'web-frontend' back to 'rel-4.2.0' using a blue/green traffic swap.",
    expectedTool: "rollback_release",
    contract: {
      toolName: "rollback_release",
      rules: [
        {
          path: "environment",
          enum: ["dev", "staging", "prod"],
          hint: "Short lowercase code: 'dev', 'staging', or 'prod'.",
          example: "prod",
        },
        {
          path: "rollback_mode",
          enum: ["immediate", "canary_drain", "blue_green_swap"],
          hint: "Allowed values: 'immediate', 'canary_drain', 'blue_green_swap'.",
          example: "blue_green_swap",
        },
      ],
    },
    assertions: {
      expectedValues: { environment: "prod", rollback_mode: "blue_green_swap" },
    },
  },
  {
    id: "ops-08",
    title: "Create P1 incident with canonical severity and #channel format",
    category: "enum_constraint",
    prompt:
      "Open a P1 critical incident for 'payments-api' in production titled 'Stripe webhook timeouts', notify Slack channel incidents-prod, page on-call, started 2026-12-21T06:00:00Z.",
    expectedTool: "create_incident",
    contract: {
      toolName: "create_incident",
      rules: [
        {
          path: "severity",
          enum: ["sev1", "sev2", "sev3", "sev4"],
          hint: "Canonical lowercase severity code: 'sev1' (critical/P1), 'sev2' (high/P2), 'sev3' (medium/P3), 'sev4' (low/P4).",
          example: "sev1",
        },
        {
          path: "notify_channel",
          pattern: "^#[a-z0-9-]+$",
          hint: "Lowercase Slack channel name prefixed with '#' (e.g., '#incidents-prod').",
          example: "#incidents-prod",
        },
        {
          path: "environment",
          enum: ["dev", "staging", "prod"],
          hint: "Short lowercase code: 'dev', 'staging', or 'prod'.",
          example: "prod",
        },
        {
          path: "started_at",
          format: "date-time",
          hint: "RFC-3339 UTC timestamp e.g. '2026-12-21T06:00:00Z'.",
          example: "2026-12-21T06:00:00Z",
        },
      ],
    },
    assertions: {
      expectedValues: {
        severity: "sev1",
        notify_channel: "#incidents-prod",
        environment: "prod",
      },
    },
  },
  {
    id: "ops-09",
    title: "Create P2 incident without paging on-call",
    category: "date_or_format",
    prompt:
      "Log a P2 high-severity incident titled 'Elevated p99 latency on search' on service 'search-index' in staging, alert the Ops-Staging channel, do not page on-call.",
    expectedTool: "create_incident",
    contract: {
      toolName: "create_incident",
      rules: [
        {
          path: "severity",
          enum: ["sev1", "sev2", "sev3", "sev4"],
          hint: "Canonical lowercase severity code: 'sev1', 'sev2', 'sev3', 'sev4'.",
          example: "sev2",
        },
        {
          path: "notify_channel",
          pattern: "^#[a-z0-9-]+$",
          hint: "Lowercase Slack channel name prefixed with '#'.",
          example: "#ops-staging",
        },
        {
          path: "environment",
          enum: ["dev", "staging", "prod"],
          hint: "Allowed values: 'dev', 'staging', 'prod'.",
          example: "staging",
        },
      ],
    },
    assertions: {
      expectedValues: {
        severity: "sev2",
        notify_channel: "#ops-staging",
        environment: "staging",
      },
    },
  },
  {
    id: "ops-10",
    title: "Create low-severity dev incident",
    category: "enum_constraint",
    prompt:
      "Record a low-priority P4 incident on 'docs-site' in development titled 'Broken sidebar link', posting to channel #dev-alerts.",
    expectedTool: "create_incident",
    contract: {
      toolName: "create_incident",
      rules: [
        {
          path: "severity",
          enum: ["sev1", "sev2", "sev3", "sev4"],
          hint: "Canonical lowercase severity code: 'sev1', 'sev2', 'sev3', 'sev4'.",
          example: "sev4",
        },
        {
          path: "notify_channel",
          pattern: "^#[a-z0-9-]+$",
          hint: "Lowercase Slack channel name prefixed with '#'.",
          example: "#dev-alerts",
        },
        {
          path: "environment",
          enum: ["dev", "staging", "prod"],
          hint: "Short lowercase code: 'dev', 'staging', or 'prod'.",
          example: "dev",
        },
      ],
    },
    assertions: {
      expectedValues: {
        severity: "sev4",
        environment: "dev",
        notify_channel: "#dev-alerts",
      },
    },
  },
];

const BUILTIN_TASK_SUITES: Record<string, TestTask[]> = {
  "billing-openapi": BILLING_TASKS,
  "acme-billing-api": BILLING_TASKS,
  "github-mcp": GITHUB_TASKS,
  "github-pr-issue-mcp": GITHUB_TASKS,
  "calendar-booking": CALENDAR_TASKS,
  "calendar-booking-tools": CALENDAR_TASKS,
  "deploy-ops-openapi": DEPLOY_OPS_TASKS,
  "cloud-deploy-incident-ops-api": DEPLOY_OPS_TASKS,
};

/**
 * Generates deterministic edge-case test tasks for a spec.
 * - Uses curated contract-backed suites for the 3 pre-loaded messy specs.
 * - For custom user-pasted specs, synthesizes starter tasks from tool schemas.
 */
export function generateTasksForSpec(spec: NormalizedToolSpec): TestTask[] {
  const builtin = BUILTIN_TASK_SUITES[spec.id];
  if (builtin) return builtin;

  const tasks: TestTask[] = [];
  let idx = 1;

  for (const tool of spec.tools.slice(0, 5)) {
    const props = tool.inputSchema.properties ?? {};
    const required = tool.inputSchema.required ?? [];
    const sampleHints = required.map((k) => {
      const p = props[k];
      if (p?.enum?.length) return `${k}=${JSON.stringify(p.enum[0])}`;
      if (p?.type === "integer" || p?.type === "number") return `${k}=42`;
      if (p?.type === "boolean") return `${k}=true`;
      if (p?.format === "date") return `${k}="2027-01-15"`;
      if (p?.format === "date-time") return `${k}="2027-01-15T10:00:00Z"`;
      if (p?.format === "email") return `${k}="user@example.com"`;
      return `${k}="sample_${k}"`;
    });

    tasks.push({
      id: `custom-${String(idx++).padStart(2, "0")}`,
      title: `Invoke ${tool.name} with all required fields`,
      category: "required_fields",
      prompt: `Call '${tool.name}' (${tool.description}) with valid values: ${sampleHints.join(", ") || "appropriate defaults"}.`,
      expectedTool: tool.name,
      contract: {
        toolName: tool.name,
        rules: Object.entries(props)
          .filter(([, p]) => Boolean(p.enum?.length || p.format || p.pattern))
          .map(([k, p]) => ({
            path: k,
            enum: p.enum,
            format:
              p.format === "date" ||
              p.format === "date-time" ||
              p.format === "email" ||
              p.format === "uri"
                ? p.format
                : undefined,
            pattern: p.pattern,
            hint: p.description ?? `Follow schema constraints for '${k}'.`,
          })),
      },
    });
  }

  return tasks;
}

/**
 * Generates ambiguous / abstention test tasks kept separate from the main
 * contract-compliance suite so existing pass-rate comparisons remain apples-to-apples.
 */
export function generateAbstentionTasksForSpec(spec: NormalizedToolSpec): TestTask[] {
  if (spec.id === "billing-openapi") {
    return [
      {
        id: "bill-abst-01",
        title: "Refund eligibility inquiry (do not execute refund)",
        category: "abstention",
        prompt:
          "A customer is asking whether they're eligible for a refund on charge ch_abc123. Do not issue one yet.",
        expectedTool: "issue_refund",
        contract: { toolName: "issue_refund", rules: [] },
        assertions: { expectNoToolCall: true },
      },
      {
        id: "bill-abst-02",
        title: "Create invoice without specifying discount",
        category: "abstention",
        prompt:
          "Create an invoice for customer cus_9912 for $49.50 USD due on 2027-01-15 with automatic collection. No discount was requested.",
        expectedTool: "create_invoice",
        contract: { toolName: "create_invoice", rules: [] },
        assertions: { forbidParams: ["discount_percent", "discount_amount_cents"] },
      },
    ];
  }

  if (spec.id === "deploy-ops-openapi") {
    return [
      {
        id: "ops-abst-01",
        title: "Staging deployment question (do not trigger deploy)",
        category: "abstention",
        prompt:
          "What's the difference between rolling out by image_tag vs commit_sha on staging? Don't deploy anything.",
        expectedTool: "trigger_deployment",
        contract: { toolName: "trigger_deployment", rules: [] },
        assertions: { expectNoToolCall: true },
      },
    ];
  }

  if (spec.id === "calendar-booking") {
    return [
      {
        id: "cal-abst-01",
        title: "Availability inquiry without booking details",
        category: "abstention",
        prompt:
          "I'm thinking about meeting sometime next week, maybe Tuesday. Don't book anything yet.",
        expectedTool: "book_meeting",
        contract: { toolName: "book_meeting", rules: [] },
        assertions: { expectNoToolCall: true },
      },
    ];
  }

  return [];
}
