import { InitialSchema1790604609747 } from './1790604609747-InitialSchema.js';
import { DocumentsAndProfile1790605530003 } from './1790605530003-DocumentsAndProfile.js';
import { Merits1790606991009 } from './1790606991009-Merits.js';
import { Applications1790622595798 } from './1790622595798-Applications.js';
import { Registry1790624635828 } from './1790624635828-Registry.js';
import { UexPositions1790757231513 } from './1790757231513-UexPositions.js';
import { Procedures1792579312356 } from './1792579312356-Procedures.js';
import { DocumentAnalysis1792845116137 } from './1792845116137-DocumentAnalysis.js';
import { FeedbackAndPreferences1792856486952 } from './1792856486952-FeedbackAndPreferences.js';
import { DocumentExpiry1792856757935 } from './1792856757935-DocumentExpiry.js';
import { AccountsAndAccess1792856837632 } from './1792856837632-AccountsAndAccess.js';
import { DocumentExpiryReview1792859043526 } from './1792859043526-DocumentExpiryReview.js';

/** Todas las migraciones, en orden. Añade aquí cada migración generada. */
export const migrations: Function[] = [
  InitialSchema1790604609747,
  DocumentsAndProfile1790605530003,
  Merits1790606991009,
  Applications1790622595798,
  Registry1790624635828,
  UexPositions1790757231513,
  Procedures1792579312356,
  DocumentAnalysis1792845116137,
  FeedbackAndPreferences1792856486952,
  DocumentExpiry1792856757935,
  AccountsAndAccess1792856837632,
  DocumentExpiryReview1792859043526,
];
