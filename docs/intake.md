# Intake: how a website form becomes a Front Desk item

Built 2026-12-10. The site is not live; nothing has been posted to the webhook by a real visitor.

## The pieces

| Piece | Where | Notes |
| --- | --- | --- |
| Front Desk board | monday, CRM workspace, board `18443627379` | Groups: New fleets (`topics`), Current clients (`group_mm9xtqhh`) |
| Columns | Status `color_mm9xkbb9`, Owner `multiple_person_mm9xryg0`, Received `date_mm9xjf86`, Request type `text_mm9xb9kh`, Contact `text_mm9x657t`, Company `text_mm9xwe78`, Details `long_text_mm9xf31e`, How they found us `text_mm9xn6s7` | Statuses: New, Acknowledged, Working, Waiting on them, Won, Closed |
| Board automation | monday | When an item is created, notify Aaron |
| Intake workflow | Zapier, "ILC Website Intake to Front Desk" | Source in `intake/workflow.ts`. Private to Aaron's Zapier login. Uses his monday connection. |
| Webhook address | `config.formEndpoint` in `site.json` | The live site posts here. The private preview never posts. |

## What the workflow does

1. Receives the post (Webhooks by Zapier, Catch Hook).
2. Drops it if the hidden trap field is filled or there is no email and no phone.
3. Creates one item: name = company and reference, status New, received date in Eastern time,
   request type, contact, company, details, and how they found us.
4. New fleets are assigned to Aaron. Client requests arrive unassigned.
5. Removes anything shaped like a Social Security number before it is written.
6. If the details run past the column's limit, posts the full text as an update on the item.
7. A post with contact details but no readable reference is still filed, marked "check it".

It never sends email and never replies to the visitor.

## Tested 2026-12-10

Five test runs in Zapier. Four draft runs: a new fleet request, a client request (with an SSN-shaped
number, which was removed), a wrapped post with no sent time, and a post with no contact details (dropped).
The first two ran on the revision just before the final one, which differs only by the safety net for a
post without a reference. Then one run of the published version, end to end, with a client request.
Two rows marked TEST were left on the board to show how a request lands.

Not tested: a real post from a browser to the webhook address. Do that on the host's test address
(launch step 6) and check the Zap run and the board row.

## Changing it

- Forms and request types: `src/data/requests.json`, then `python3 tools/make_field_map.py`.
- A new column on the board: add it in monday, then add its key to `intake/workflow.ts` and publish
  the workflow again in Zapier. The file here is a copy; Zapier runs its own.
- To stop intake: turn the workflow off in Zapier. With `formEndpoint` emptied in `site.json`,
  forms open a pre-addressed email instead.
