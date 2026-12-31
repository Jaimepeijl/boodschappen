import { HttpErrorResponse } from '@angular/common/http';
import { TimeoutError } from 'rxjs';

export const NO_CONNECTION = 'Geen verbinding. Probeer het zo nog eens.';

const MESSAGES: Record<string, string> = {
  WRONG_CREDENTIALS: 'Naam of wachtwoord klopt niet.',
  USER_CHANGED: 'Er is intussen iemand anders ingelogd op dit apparaat.',
  TOO_MANY_ATTEMPTS: 'Te vaak geprobeerd. Wacht een kwartier.',
  CURRENT_PASSWORD_WRONG: 'Je huidige wachtwoord klopt niet.',
  PASSWORD_INVALID: 'Kies een wachtwoord van minstens 10 en hoogstens 72 tekens.',
  USERNAME_INVALID:
    'Een gebruikersnaam heeft 3 tot 32 tekens: letters, cijfers, punten, streepjes of lage streepjes.',
  USERNAME_TAKEN: 'Deze gebruikersnaam is al bezet. Kies een andere.',
  DISPLAY_NAME_INVALID: 'Vul een naam in van hoogstens 40 tekens.',
  HOUSEHOLD_NAME_INVALID: 'Vul een naam in van hoogstens 40 tekens.',
  HAS_HOUSEHOLD: 'Je zit al in een ander huishouden.',
  ALREADY_MEMBER: 'Je doet hier al aan mee.',
  LAST_MANAGER: 'Een huishouden heeft altijd een beheerder nodig.',
  NO_HOUSEHOLD: 'Hiervoor moet je in een huishouden zitten.',
  LINK_USED:
    'Deze link is al gebruikt. Heb je al een account? Log dan in. Vraag anders een nieuwe link.',
  LINK_EXPIRED: 'Deze link is verlopen. Vraag een nieuwe.',
  LINK_REVOKED: 'Deze link is ingetrokken. Vraag een nieuwe.',
  LINK_UNKNOWN: 'Deze link klopt niet. Kopieer hem opnieuw of vraag een nieuwe.',
  LIST_NAME_INVALID: 'Vul een naam in van hoogstens 60 tekens.',
  NOT_ALLOWED: 'Je mag deze lijst alleen bekijken.',
  ITEM_NAME_INVALID: 'Vul een naam in van hoogstens 100 tekens.',
  ITEM_EXISTS: 'Dit product staat al op de lijst.',
  ITEM_DELETED: 'Iemand anders heeft dit product verwijderd.',
  CATEGORY_EXISTS: 'Deze categorie bestaat al.',
  CATEGORY_NAME_INVALID: 'Vul een naam in van hoogstens 40 tekens.',
  STORE_EXISTS: 'Deze supermarkt bestaat al.',
  STORE_NAME_INVALID: 'Vul een naam in van hoogstens 40 tekens.',
  STORE_DELETED: 'Deze supermarkt bestaat niet meer.',
  TRIP_GONE: 'Deze tocht is net veranderd. Kies nog eens.',
  COMPANION_INVALID: 'Deze persoon kun je niet meer kiezen.',
  AMOUNT_INVALID: 'Kies een aantal van 1 tot en met 999.',
  QUANTITY_INVALID: 'De hoeveelheid mag hoogstens 50 tekens zijn.',
  HAS_BABY: 'Je houdt al een andere baby bij.',
  BABY_NAME_INVALID: 'Vul een naam in van hoogstens 40 tekens.',
  ENTRY_INVALID: 'Dit kon niet worden opgeslagen. Controleer de tijden.',
  PERIOD_INVALID: 'Deze periode klopt niet. Kies andere datums.',
  NOTE_INVALID: 'De notitie mag hoogstens 500 tekens zijn.',
};

/** Our own server explains every refusal with a code. */
export function errorCode(error: unknown): string | undefined {
  const code = error instanceof HttpErrorResponse ? error.error?.code : undefined;
  return typeof code === 'string' && code ? code : undefined;
}

/** Also when the tunnel answers with its own page instead of our server. */
export function isConnectionError(error: unknown): boolean {
  if (error instanceof TimeoutError) return true;
  if (!(error instanceof HttpErrorResponse) || errorCode(error)) return false;
  return [0, 200, 404].includes(error.status) || error.status >= 502;
}

/**
 * What to do with a change that failed. Only a refusal is final; in all other cases the change is
 * kept and sent again: after logging in, with a connection, with a new cookie or simply later.
 */
export type Failure = 'refused' | 'loggedOut' | 'offline' | 'noCookie' | 'later';

export function failureOf(error: unknown): Failure {
  const status = error instanceof HttpErrorResponse ? error.status : 0;
  if (errorCode(error) === 'USER_CHANGED') return 'loggedOut';
  if (errorCode(error) || status === 400) return 'refused';
  if (status === 401) return 'loggedOut';
  if (isConnectionError(error)) return 'offline';
  // Without a code, 403 means that the cookie for changes is missing.
  return status === 403 ? 'noCookie' : 'later';
}

export function errorMessage(error: unknown): string {
  if (isConnectionError(error)) return NO_CONNECTION;
  return MESSAGES[errorCode(error) ?? ''] ?? 'Er ging iets mis. Probeer het opnieuw.';
}
