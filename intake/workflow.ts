import { defineDurable } from '@zapier/zapier-durable';
import { createZapierSdk } from '@zapier/zapier-sdk';
import { z } from 'zod';

/*
 * ILC website intake.
 * Every form on the website posts to one webhook. This workflow turns each post into one
 * item on the Front Desk board in monday. It creates and routes; it never emails or replies.
 * Field names match docs/intake-field-map.md in the website repository.
 */

const sdk = createZapierSdk();

// One form field. Forms post text; a parser may hand back a number or a boolean.
const field = z.union([z.string(), z.number(), z.boolean()]).nullable().optional();

const InputSchema = z
  .object({
    _ref: field,
    _type: field,
    _label: field,
    _queue: field,
    _audience: field,
    _page: field,
    _submitted: field,
    _landing: field,
    _referrer: field,
    _utm_source: field,
    _utm_medium: field,
    _utm_campaign: field,
    _gotcha: field,
    name: field,
    email: field,
    phone: field,
    company: field,
    message: field,
    heard: field,
    tool_used: field,
    tool_summary: field,
  })
  .loose();

const MONDAY_APP_KEY = 'MondayCLIAPI';
const MONDAY_CONNECTION = 'monday_ilc';

const BOARD_ID = 18443627379; // Front Desk
const GROUP_NEW_FLEETS = 'topics';
const GROUP_CURRENT_CLIENTS = 'group_mm9xtqhh';
const FIRST_OWNER_NEW_FLEETS = '65229969'; // Aaron McNeal. Client requests arrive unassigned.

// Column keys exactly as the monday Create Item action names them for this board.
const col = (id: string, type: string) => JSON.stringify({ id, type });
const COL_STATUS = col('color_mm9xkbb9', 'color');
const COL_OWNER = col('multiple_person_mm9xryg0', 'multiple-person');
const COL_RECEIVED = col('date_mm9xjf86', 'date');
const COL_REQUEST_TYPE = col('text_mm9xb9kh', 'text');
const COL_CONTACT = col('text_mm9x657t', 'text');
const COL_COMPANY = col('text_mm9xwe78', 'text');
const COL_DETAILS = col('long_text_mm9xf31e', 'long-text');
const COL_FOUND_US = col('text_mm9xn6s7', 'text');

const REF_PATTERN = /^ILC-[0-9]{6}-[A-Z0-9]{4}$/;
const SSN_PATTERN = /(^|[^0-9])[0-9]{3}-[0-9]{2}-[0-9]{4}(?![0-9])/g;
const NEWLINE = String.fromCharCode(10);
const DETAILS_LIMIT = 1900;
const SHOWN_ELSEWHERE = new Set(['name', 'email', 'phone', 'company', 'message', 'heard', 'tool_used', 'tool_summary']);

function text(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).replace(SSN_PATTERN, '$1[number removed]').trim();
}

function clip(value: string, max: number): string {
  return value.length > max ? value.slice(0, max - 1) + '…' : value;
}

// A sender may wrap the form in an outer object. Use the first object that carries a reference.
function unwrap(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const outer = raw as Record<string, unknown>;
  if ('_ref' in outer) return outer;
  for (const value of Object.values(outer)) {
    if (value && typeof value === 'object' && !Array.isArray(value) && '_ref' in (value as object)) {
      return value as Record<string, unknown>;
    }
  }
  return outer;
}

// The calendar day in Eastern time, as YYYY-MM-DD, for an ISO timestamp.
function easternDay(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(t));
}

export default defineDurable({
  name: 'ilc-website-intake-to-front-desk',
  inputSchema: InputSchema,
  run: async (ctx, rawInput) => {
    const input = InputSchema.parse(unwrap(rawInput)) as Record<string, unknown>;

    const sentRef = text(input._ref);
    const hasRef = REF_PATTERN.test(sentRef);
    const email = text(input.email);
    const phone = text(input.phone);

    // Filters. A post with no way to reply is dropped. A post that has contact details but no
    // readable reference is still filed, marked as such, so a real request is never lost.
    if (text(input._gotcha)) return { skipped: true, reason: 'honeypot-filled' };
    if (!email && !phone) return { skipped: true, reason: 'no-contact-details' };

    const ref = hasRef ? sentRef : 'no reference';
    const name = text(input.name);
    const company = text(input.company);
    const requestType = hasRef
      ? text(input._label) || text(input._type) || 'Website request'
      : 'Website post without a reference (check it)';
    const isClient = text(input._audience).toLowerCase() === 'client';

    const extras = Object.keys(input)
      .filter((key) => !key.startsWith('_') && !SHOWN_ELSEWHERE.has(key))
      .map((key) => ({ key, value: text(input[key]) }))
      .filter((pair) => pair.value)
      .map((pair) => pair.key.replace(/_/g, ' ') + ': ' + pair.value);

    const detailLines = [
      text(input.message),
      ...extras,
      text(input.tool_used) ? 'Tool used: ' + text(input.tool_used) : '',
      text(input.tool_summary),
      ['Reference ' + ref, text(input._type), text(input._queue) ? 'queue ' + text(input._queue) : '', text(input._page)]
        .filter(Boolean)
        .join(' · '),
    ].filter(Boolean);
    const details = detailLines.join(NEWLINE);
    const tooLong = details.length > DETAILS_LIMIT;

    const foundUs = clip(
      [
        text(input.heard),
        text(input._landing) ? 'first page ' + text(input._landing) : '',
        text(input._referrer) ? 'from ' + text(input._referrer) : '',
        text(input._utm_source) ? 'source ' + text(input._utm_source) : '',
        text(input._utm_medium) ? 'medium ' + text(input._utm_medium) : '',
        text(input._utm_campaign) ? 'campaign ' + text(input._utm_campaign) : '',
      ]
        .filter(Boolean)
        .join('; '),
      250,
    );

    // Dates are worked out inside a step: the runtime only allows clock and Date calls there.
    const received = await ctx.step('set-received-date', async () =>
      easternDay(text(input._submitted)) || easternDay(new Date().toISOString()),
    );

    const itemName = clip((company || name || 'Unknown sender') + ' · ' + ref, 250);

    const inputs: Record<string, unknown> = {
      board_id: BOARD_ID,
      group_id: isClient ? GROUP_CURRENT_CLIENTS : GROUP_NEW_FLEETS,
      item_name: itemName,
      [COL_STATUS]: 'New',
      [COL_RECEIVED]: received,
      [COL_REQUEST_TYPE]: clip(requestType, 250),
      [COL_CONTACT]: clip([name, email, phone].filter(Boolean).join(' · '), 250),
      [COL_COMPANY]: clip(company, 250),
      [COL_DETAILS]: tooLong ? details.slice(0, DETAILS_LIMIT - 60) + '… (continues in the update on this item)' : details,
      [COL_FOUND_US]: foundUs,
    };
    if (!isClient) inputs[COL_OWNER] = [FIRST_OWNER_NEW_FLEETS];

    const created = await ctx.step('create-front-desk-item', async () =>
      sdk.runAction({
        appKey: MONDAY_APP_KEY,
        actionType: 'write',
        actionKey: 'create_item',
        connection: MONDAY_CONNECTION,
        inputs,
      }),
    );

    const record = (created.data[0] ?? {}) as { data?: { create_item?: { id?: string | number } } };
    const itemId = record.data?.create_item?.id ? String(record.data.create_item.id) : '';

    if (tooLong && itemId) {
      await ctx.step('post-full-details', async () =>
        sdk.runAction({
          appKey: MONDAY_APP_KEY,
          actionType: 'write',
          actionKey: 'create_update',
          connection: MONDAY_CONNECTION,
          inputs: { item_id: Number(itemId), body: details },
        }),
      );
    }

    return { created: true, ref, hasRef, itemId, group: isClient ? 'Current clients' : 'New fleets', requestType };
  },
});
