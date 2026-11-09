---
name: weekly-report
description: Write the weekly Kitebird sales report from the MCP tools. Use when asked for a weekly summary, a sales report, or "how did we do this week".
---

# Weekly sales report

Use only numbers returned by the `kitebird` MCP tools. Never estimate or round differently from the tool output.

1. `sales_summary` with `period: "last_7_days"` and `group_by: "channel"`. It already includes the previous 7 days and the % change.
2. `top_products` with `period: "last_7_days"`, `limit: 5`.
3. `find_customers` with `inactive_days: 60`, `min_lifetime_spend: 300`, `limit: 10`. These are win-back candidates.
4. Write the report in this order:
   - **Headline:** revenue, orders, average order value, each with the % change against the previous week.
   - **Top products:** a 5-row table with units and revenue.
   - **Channels:** one line per channel.
   - **Win-back list:** name, city, lifetime spend, days since last order.
   - **Three suggested actions,** each tied to a number above.
5. Put the data's as-of date at the top. It is not today's real date.
6. If the user asks for follow-up tasks, propose them first. Call `create_task` only after they agree; it needs approval and may be disabled.
