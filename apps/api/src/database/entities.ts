import { AuthToken } from '../auth/auth-token.entity.js';
import { Document } from '../documents/document.entity.js';
import { Feedback } from '../feedback/feedback.entity.js';
import { PackageDocument } from '../generation/package-document.entity.js';
import { PackageFile } from '../generation/package-file.entity.js';
import { Package } from '../generation/package.entity.js';
import { MeritDocument } from '../merits/merit-document.entity.js';
import { Merit } from '../merits/merit.entity.js';
import { Position } from '../positions/position.entity.js';
import { UserPreferences } from '../preferences/user-preferences.entity.js';
import { ProcedureDocument } from '../procedures/procedure-document.entity.js';
import { ProcedureMerit } from '../procedures/procedure-merit.entity.js';
import { Procedure } from '../procedures/procedure.entity.js';
import { RegistryEntry } from '../procedures/registry-entry.entity.js';
import { DegreeVerification } from '../profile/degree-verification.entity.js';
import { FamilyMember } from '../profile/family-member.entity.js';
import { Profile } from '../profile/profile.entity.js';
import { User } from '../users/user.entity.js';

/** Todas las entidades de TypeORM. Añade aquí cada entidad nueva. */
export const entities = [
  User,
  Document,
  Profile,
  DegreeVerification,
  FamilyMember,
  Merit,
  MeritDocument,
  Position,
  Procedure,
  ProcedureMerit,
  ProcedureDocument,
  Package,
  PackageFile,
  PackageDocument,
  RegistryEntry,
  Feedback,
  UserPreferences,
  AuthToken,
];
