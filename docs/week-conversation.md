# Plan my week with AI

In Week, keep Work and Personal visible and choose **Plan my week with AI**. The planner reads the dates currently on screen, including custom ranges across New Year. The time strip covers 6 am through 10 pm. The text also covers times outside the strip. Times use the browser’s local zone. Blank space never confirms availability.

## What changes

Each reply proposes a draft. Tap a suggested day to see it. **Protect time** keeps a block in place across revisions. To change it, allow moves first. Questions and overlaps block saving. The conflict check covers visible timed tasks, events including overnight spans, timed dinners and routines shown on Week. All-day notices provide context. Entries without a duration are estimated at 30 minutes. Hidden calendars, filters and incomplete reads can leave gaps.

A draft stays in this tab for this account, range and filter combination. Clear it on shared devices. Dismiss, revise or undo a draft change. **Save private task** uses the existing task writer for one timed task with its duration. The app offers Undo for a saved addition. A matching undated week task opens its existing details. The planner never sends messages, assigns work, shares a task or writes a calendar event. A web preview can still use real account data. Use test accounts for save checks.

## AI and privacy

Opening the planner checks the signed-in member and sends a capability check without schedule details. The dedicated week mode uses the configured Claude model and the existing allowance controls. Only after Send does Claude receive visible titles and times, proposed blocks and recent chat. The checkbox includes the private “What Symphony knows” note. It starts off. The planner never writes the note.

If the deployed function lacks week support, the planner can use the browser’s on-device language model. When available for download, **Set up on-device AI** starts browser setup only after you click. This may download several GB. **Show download progress** follows a pending download. Keep the tab open and use Wi-Fi. The setup step does not pass your week to the model. When the browser lacks this feature, try current desktop Chrome on an eligible device. This path has no memory note, server model call or automatic model download. The provider is shown before sending and stays fixed during the conversation. No rules-based replies or ordinary action-taking agent calls. When neither is ready, the draft stays in storage and the user can retry.

## Preview and release checks

1. A web build alone cannot enable hosted week mode. For Claude, use an isolated preview of symphony-agent with the shared contract and point the preview build’s VITE_AGENT_FUNCTION to that copy. Confirm the member check and the provider label before testing.
2. Use a signed-in test account. Try two family afternoons and a writing block. Protect family time, then introduce a noisy morning and a childcare change. Check affected hours and questions. Confirm there are no writes before approval. Save one task, verify it on Today and undo it.
3. Check a second account and a paired display for isolation. Test provider failure, retry, filter changes, the seven-day view across New Year and a phone. Run the full build and test suite before release.
4. After approval, merge before deploying the matching agent. To roll back, revert the web change first. The server mode is additive and requires no database migration. Tasks previously saved remain in the account.
