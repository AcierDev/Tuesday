const POSTAL_CODES: Readonly<Record<string, string>> = {
  ALABAMA: "AL", ALASKA: "AK", ARIZONA: "AZ", ARKANSAS: "AR",
  CALIFORNIA: "CA", COLORADO: "CO", CONNECTICUT: "CT", DELAWARE: "DE",
  "DISTRICT OF COLUMBIA": "DC", FLORIDA: "FL", GEORGIA: "GA", HAWAII: "HI",
  IDAHO: "ID", ILLINOIS: "IL", INDIANA: "IN", IOWA: "IA", KANSAS: "KS",
  KENTUCKY: "KY", LOUISIANA: "LA", MAINE: "ME", MARYLAND: "MD",
  MASSACHUSETTS: "MA", MICHIGAN: "MI", MINNESOTA: "MN", MISSISSIPPI: "MS",
  MISSOURI: "MO", MONTANA: "MT", NEBRASKA: "NE", NEVADA: "NV",
  "NEW HAMPSHIRE": "NH", "NEW JERSEY": "NJ", "NEW MEXICO": "NM", "NEW YORK": "NY",
  "NORTH CAROLINA": "NC", "NORTH DAKOTA": "ND", OHIO: "OH", OKLAHOMA: "OK",
  OREGON: "OR", PENNSYLVANIA: "PA", "RHODE ISLAND": "RI", "SOUTH CAROLINA": "SC",
  "SOUTH DAKOTA": "SD", TENNESSEE: "TN", TEXAS: "TX", UTAH: "UT", VERMONT: "VT",
  VIRGINIA: "VA", WASHINGTON: "WA", "WEST VIRGINIA": "WV", WISCONSIN: "WI", WYOMING: "WY",
  "AMERICAN SAMOA": "AS", GUAM: "GU", "NORTHERN MARIANA ISLANDS": "MP",
  "PUERTO RICO": "PR", "VIRGIN ISLANDS": "VI", "US VIRGIN ISLANDS": "VI",
  ALBERTA: "AB", "BRITISH COLUMBIA": "BC", MANITOBA: "MB", "NEW BRUNSWICK": "NB",
  "NEWFOUNDLAND AND LABRADOR": "NL", "NORTHWEST TERRITORIES": "NT", "NOVA SCOTIA": "NS",
  NUNAVUT: "NU", ONTARIO: "ON", "PRINCE EDWARD ISLAND": "PE", QUEBEC: "QC",
  SASKATCHEWAN: "SK", YUKON: "YT",
};

export function destinationStateCode(state?: string | null): string | undefined {
  const normalized = state?.normalize("NFD").replace(/\p{Diacritic}/gu, "")
    .replaceAll(".", "").trim().replace(/\s+/g, " ").toUpperCase();
  if (!normalized) return undefined;
  return /^[A-Z]{2}$/.test(normalized) ? normalized : POSTAL_CODES[normalized];
}

export function OrderDestinationState({ code }: { code?: string }) {
  if (!code) return null;
  return (
    <span className="inline-flex h-[0.89375rem] shrink-0 items-center justify-center rounded-sm bg-slate-200 px-1.5 text-[0.525rem] font-bold leading-none tracking-wide text-slate-800 ring-1 ring-inset ring-slate-400/60 dark:bg-slate-600/80 dark:text-slate-100 dark:ring-slate-400/50">
      {code}
    </span>
  );
}
