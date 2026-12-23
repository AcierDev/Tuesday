export const RUSHED_TOKEN = /\(rushed\)/i;

/** Rushed orders carry "(rushed)" in the customer name. */
export const isRushedName = (name: string | null | undefined) => RUSHED_TOKEN.test(name ?? "");
