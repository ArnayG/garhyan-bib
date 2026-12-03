import account from "./account";
import app from "./app";
import dialogs from "./dialogs";
import editor from "./editor";
import messages from "./messages";

export type Part = { es: Record<string, string>; pt: Record<string, string> };

const parts: Part[] = [app, editor, dialogs, account, messages];
export default parts;
