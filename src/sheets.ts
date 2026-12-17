/**
 * Contact store — two backends behind one interface:
 *  - DEMO_MODE=1 : in-memory store, no credentials needed (try it instantly)
 *  - otherwise   : one Google Sheet, accessed with a service account whose
 *                  JSON lives in the GOOGLE_SERVICE_ACCOUNT_JSON env var.
 *
 * By design there is NO delete and NO bulk update anywhere in this module:
 * the capability simply does not exist on the server.
 */
import { google, sheets_v4 } from "googleapis";

export interface Contact {
  name: string;
  email: string;
  phone: string;
  company: string;
  notes: string;
}

export interface ContactStore {
  search(query: string): Promise<Contact[]>;
  add(contact: Contact): Promise<{ row: number }>;
}

const HEADERS: (keyof Contact)[] = ["name", "email", "phone", "company", "notes"];

/* ------------------------------------------------------------------ */
/* Demo backend: in-memory, so reviewers can run the server with zero  */
/* Google setup (DEMO_MODE=1 npm start).                               */
/* ------------------------------------------------------------------ */
class InMemoryStore implements ContactStore {
  private rows: Contact[] = [
    { name: "Awa Traoré", email: "awa@example.com", phone: "+226 70 00 00 01", company: "Faso Foods", notes: "Met at SIAO 2026" },
    { name: "David Cohen", email: "david@example.com", phone: "+972 50 000 0002", company: "Cohen Imports", notes: "Interested in Q1 order" },
    { name: "Marie Dupont", email: "marie@example.com", phone: "+33 6 00 00 00 03", company: "Dupont SARL", notes: "" },
  ];

  async search(query: string): Promise<Contact[]> {
    const q = query.trim().toLowerCase();
    if (!q) return this.rows.slice(0, 20);
    return this.rows.filter((r) =>
      HEADERS.some((h) => r[h].toLowerCase().includes(q)),
    );
  }

  async add(contact: Contact): Promise<{ row: number }> {
    this.rows.push(contact);
    return { row: this.rows.length + 1 }; // +1 for the header row
  }
}

/* ------------------------------------------------------------------ */
/* Google Sheets backend: read-and-append only.                        */
/* Scope note: googleapis offers a readonly scope, but append needs    */
/* write; we therefore use the narrowest scope that allows append      */
/* (spreadsheets, limited to the single Sheet shared with the service  */
/* account — it can open nothing else).                                */
/* ------------------------------------------------------------------ */
class GoogleSheetStore implements ContactStore {
  private api: sheets_v4.Sheets;
  private spreadsheetId: string;
  private tab: string;

  constructor() {
    const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
    const spreadsheetId = process.env.SPREADSHEET_ID;
    if (!raw || !spreadsheetId) {
      throw new Error(
        "Set GOOGLE_SERVICE_ACCOUNT_JSON and SPREADSHEET_ID, or run with DEMO_MODE=1.",
      );
    }
    const credentials = JSON.parse(raw);
    const auth = new google.auth.GoogleAuth({
      credentials,
      scopes: ["https://www.googleapis.com/auth/spreadsheets"],
    });
    this.api = google.sheets({ version: "v4", auth });
    this.spreadsheetId = spreadsheetId;
    this.tab = process.env.SHEET_TAB ?? "Contacts";
  }

  private async readAll(): Promise<Contact[]> {
    const res = await this.api.spreadsheets.values.get({
      spreadsheetId: this.spreadsheetId,
      range: `${this.tab}!A2:E`,
    });
    const values = res.data.values ?? [];
    return values.map((row) => ({
      name: row[0] ?? "",
      email: row[1] ?? "",
      phone: row[2] ?? "",
      company: row[3] ?? "",
      notes: row[4] ?? "",
    }));
  }

  async search(query: string): Promise<Contact[]> {
    const q = query.trim().toLowerCase();
    const rows = await this.readAll();
    if (!q) return rows.slice(0, 20);
    return rows.filter((r) =>
      HEADERS.some((h) => r[h].toLowerCase().includes(q)),
    );
  }

  async add(contact: Contact): Promise<{ row: number }> {
    const res = await this.api.spreadsheets.values.append({
      spreadsheetId: this.spreadsheetId,
      range: `${this.tab}!A:E`,
      valueInputOption: "RAW",
      insertDataOption: "INSERT_ROWS",
      requestBody: { values: [HEADERS.map((h) => contact[h])] },
    });
    const updatedRange = res.data.updates?.updatedRange ?? "";
    const match = updatedRange.match(/![A-Z]+(\d+)/);
    return { row: match ? Number(match[1]) : -1 };
  }
}

export function createStore(): ContactStore {
  return process.env.DEMO_MODE === "1" ? new InMemoryStore() : new GoogleSheetStore();
}
