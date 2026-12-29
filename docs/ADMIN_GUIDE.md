# Administrator Guide

## Initial setup

Run `setupDatabase()` and then the one-time `bootstrapAdmin(realEmail, realName)` function from the Apps Script editor. This deliberate step avoids inventing an administrator. Set `MS_TENANT_ID`, `MS_CLIENT_ID`, `MAIL_SENDER` and `FRONTEND_URL` in `SETTINGS` before sign-in. To add staff, export users from the Microsoft 365 admin center and use **Administration → Users → Add staff from Microsoft 365**.

## Configuration order

1. Add active departments with unique names and codes.
2. Add users with their real Google email, department, position, capabilities, and active state.
3. Maintain each employee's active state, application access, department, and position. `Can Create RFA` enables requester access, `Can Approve RFA` makes an active employee selectable in every approval stage, and `Can Implement RFA` enables implementation and close actions. New RFA routes draw from active approvers; an employee's approval stage is chosen per RFA, not as a permanent role.
4. Keep the Approval Matrix only when historical RFAs still depend on its legacy routing records.
5. Use a real requester and approver to run the acceptance scenarios in `docs/TESTING.md`.

Requester and approver are not exclusive roles. The server rejects a requester who attempts to add themself to the same RFA's saved route.

Deactivate obsolete users, departments, or matrix routes instead of deleting spreadsheet rows. Historical RFAs continue to show the identities copied at the time of action.

The **System Logs** tab shows recent audit events and notification delivery results. `FAILED` contains the delivery error (Outlook, then Google if both failed); `PENDING` indicates email was disabled in settings. Correct the cause before manually retriggering a workflow event—do not edit a notification record to claim delivery.

Queued approval requests are checked again when sent. `SKIPPED` means the recipient has already acted, the workflow has advanced, the assignment was handed over, or the request was resubmitted. These outdated messages are not sent or retried.

To check real mailbox delivery, open **System Logs → Test email notifications** and choose **Send test email to my admin address**. This sends one labeled message through the configured email service to the authenticated administrator only. The result and notification log confirm acceptance by the mail service; check the recipient inbox to confirm delivery.

## Imported department approval policy

The JSON setup import also accepts an `approvalPolicy` object containing `executiveEmail`, `allRfasViewerEmails`, and `routes`. Each route identifies an active `departmentName` (or `departmentId`) and supplies email arrays for `requestors`, `budgetReviewNoting`, `finalUpTo30000`, `recommendingOver30000`, and `finalOver30000`. Import users first so every referenced identity exists. The policy is validated before replacing the `DEPARTMENT_APPROVAL_POLICY_V1` setting. View the imported routes under **Administration → Approval Matrix**.

For new RFAs, finance reviewers act first. At PHP 30,000 or less, the designated officer approves. Above PHP 30,000, the listed recommending officer acts before the Executive Director. Above PHP 100,000, the final approver must attest to consulting both the CFO and the President; that attestation is recorded with the approval. Self-approval is blocked, and a designated officer's own request goes to the Executive Director. The Executive Director's own request is blocked until an independent authorized route is arranged. Existing RFAs keep their original workflow version.

Users listed as requestors for several departments can select among those departments when creating an RFA. The server validates that selection. All-RFA viewing follows `allRfasViewerEmails`, with existing administrators retaining access. This does not grant administrator privileges or change expense-report permissions.

To send welcome messages, import a payload with `inviteImportedEmails` listing only the intended new accounts. Each recipient must appear in a recorded import's `createdUsers` audit data. Successful invitations are logged as `USER_INVITATION` / `SENT` in **System Logs** and will not be resent on retry. A `SENDING` record means the outcome is uncertain: reconcile it with the mailbox before retrying. Invitations use the configured `FRONTEND_URL` and existing mail delivery settings.
# Budget management

Administrators can configure department budgets, over-budget policy, and expense categories under **Budget Management**, and filter/export financial RFAs from **Expense Reports**. Budget changes must use a reasoned adjustment rather than overwriting history. See [Budget Management](BUDGET_MANAGEMENT.md).
