import { createContext, useContext } from "react";
import type { AuthState } from "../api/types";

export interface AuthValue {
  /** null until the server has answered. */
  auth: AuthState | null;
  /** Ends this browser's session (and clears what this browser remembers about studying). */
  signOut: () => void;
  /** After the session ended elsewhere (sign out everywhere): update the screen without asking the server again. */
  endedHere: () => void;
}

const NOTHING: AuthValue = { auth: null, signOut: () => undefined, endedHere: () => undefined };

/** Who is signed in, for any part of the app that needs to show it. Outside a provider there is nobody, and nothing is shown. */
export const AuthContext = createContext<AuthValue>(NOTHING);
export const useAuth = (): AuthValue => useContext(AuthContext);
