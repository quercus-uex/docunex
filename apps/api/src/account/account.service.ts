import { type AccountDto, PROCEDURE_KIND_INFO } from '@docunex/shared';
import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import * as argon2 from 'argon2';
import { DataSource } from 'typeorm';
import { createZip, type ZipEntry } from '../common/zip.js';
import { Document } from '../documents/document.entity.js';
import { Feedback } from '../feedback/feedback.entity.js';
import { PackageFile } from '../generation/package-file.entity.js';
import { Package } from '../generation/package.entity.js';
import { accountDeletedMail } from '../mail/mail-templates.js';
import { MailService } from '../mail/mail.service.js';
import { Merit } from '../merits/merit.entity.js';
import { Position } from '../positions/position.entity.js';
import { UserPreferences } from '../preferences/user-preferences.entity.js';
import { Procedure } from '../procedures/procedure.entity.js';
import { RegistryEntry } from '../procedures/registry-entry.entity.js';
import { DegreeVerification } from '../profile/degree-verification.entity.js';
import { FamilyMember } from '../profile/family-member.entity.js';
import { Profile } from '../profile/profile.entity.js';
import { StorageService } from '../storage/storage.service.js';
import { User } from '../users/user.entity.js';
import { UsersService } from '../users/users.service.js';
import { documentFilename, exportJson, safeFilename, UniqueNames } from './account-export.js';

/** Fecha local en formato AAAA-MM-DD, para el nombre del ZIP. */
function today(): string {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
}

@Injectable()
export class AccountService {
  private readonly logger = new Logger(AccountService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly users: UsersService,
    private readonly storage: StorageService,
    private readonly mail: MailService,
  ) {}

  async get(userId: string): Promise<AccountDto> {
    const user = await this.users.findByIdWithPassword(userId);
    if (!user) throw new NotFoundException('Cuenta no encontrada');
    return {
      email: user.email,
      createdAt: user.createdAt.toISOString(),
      hasPassword: user.passwordHash !== null,
      hasSso: user.oidcSubject !== null,
    };
  }

  /**
   * Todos los datos del usuario en un ZIP: `datos.json` con lo que hay en la base de datos, los
   * documentos tal como se subieron y los ficheros de los expedientes generados.
   */
  async export(userId: string): Promise<{ data: Buffer; filename: string }> {
    const manager = this.dataSource.manager;
    const user = await manager.findOneBy(User, { id: userId });
    if (!user) throw new NotFoundException('Cuenta no encontrada');
    const byUser = { where: { userId }, order: { createdAt: 'ASC' as const } };
    const [
      profile,
      familyMembers,
      degreeVerifications,
      merits,
      positions,
      procedures,
      registryEntries,
      documents,
      packages,
      feedback,
      preferences,
    ] = await Promise.all([
      manager.findOneBy(Profile, { userId }),
      manager.find(FamilyMember, byUser),
      manager.find(DegreeVerification, byUser),
      manager.find(Merit, { ...byUser, relations: { documents: true } }),
      manager.find(Position, byUser),
      manager.find(Procedure, { ...byUser, relations: { documents: true, merits: true } }),
      manager.find(RegistryEntry, byUser),
      manager.find(Document, byUser),
      manager.find(Package, { ...byUser, relations: { files: true, documents: true } }),
      manager.find(Feedback, byUser),
      manager.findOneBy(UserPreferences, { userId }),
    ]);

    const names = new UniqueNames();
    const entries: ZipEntry[] = [];
    const missing: string[] = [];
    const add = async (path: string, key: string): Promise<string | null> => {
      try {
        const data = await this.storage.read(key);
        const name = names.take(path);
        entries.push({ name, data });
        return name;
      } catch (error) {
        this.logger.warn(`Exportación de ${userId}: no se pudo leer ${key}: ${String(error)}`);
        missing.push(path);
        return null;
      }
    };

    const documentFiles = new Map<string, string | null>();
    for (const document of documents) {
      documentFiles.set(
        document.id,
        await add(`documentos/${documentFilename(document)}`, document.originalKey),
      );
    }

    const positionCodes = new Map(positions.map((position) => [position.id, position.code]));
    const procedureLabels = new Map(
      procedures.map((procedure) => [
        procedure.id,
        `${PROCEDURE_KIND_INFO[procedure.kind].shortLabel} ${positionCodes.get(procedure.positionId) ?? ''}`.trim(),
      ]),
    );
    const packageFiles = new Map<string, string | null>();
    for (const pkg of packages) {
      if (pkg.status !== 'done') continue;
      const folder = safeFilename(
        `${procedureLabels.get(pkg.procedureId) ?? 'Trámite'} v${pkg.version}`,
      );
      for (const file of [...(pkg.files ?? [])].sort((a, b) => a.index - b.index)) {
        packageFiles.set(
          `${pkg.id}/${file.index}`,
          await add(`expedientes/${folder}/${safeFilename(file.filename)}`, file.storageKey),
        );
      }
    }

    const json = exportJson({
      exportadoEl: new Date().toISOString(),
      descripcion:
        'Datos de tu cuenta de DocUNEx. Los documentos que subiste están en la carpeta «documentos» y los ficheros generados de cada trámite, en «expedientes».',
      ...(missing.length > 0 && { ficherosNoDisponibles: missing }),
      cuenta: {
        email: user.email,
        createdAt: user.createdAt,
        emailVerifiedAt: user.emailVerifiedAt,
        inicioDeSesionUnico: user.oidcSubject !== null,
      },
      perfil: profile,
      familiares: familyMembers,
      verificacionesDeTitulo: degreeVerifications,
      documentos: documents.map((document) => ({
        ...document,
        ficheroEnElZip: documentFiles.get(document.id) ?? null,
      })),
      meritos: merits,
      plazas: positions,
      tramites: procedures,
      registros: registryEntries,
      mensajesDeSoporte: feedback,
      preferencias: preferences,
      expedientes: packages.map((pkg) => ({
        ...pkg,
        files: (pkg.files ?? []).map((file: PackageFile) => ({
          ...file,
          ficheroEnElZip: packageFiles.get(`${pkg.id}/${file.index}`) ?? null,
        })),
      })),
    });
    entries.unshift({ name: 'datos.json', data: Buffer.from(json, 'utf8') });
    return { data: createZip(entries), filename: `DocUNEx - mis datos ${today()}.zip` };
  }

  /**
   * Borra la cuenta: la fila del usuario (todo lo demás se borra en cascada) y después sus
   * ficheros. Se confirma con la contraseña o, si no tiene, escribiendo el correo.
   */
  async delete(userId: string, confirmation: string): Promise<void> {
    const user = await this.users.findByIdWithPassword(userId);
    if (!user) throw new NotFoundException('Cuenta no encontrada');
    const confirmed = user.passwordHash
      ? await argon2.verify(user.passwordHash, confirmation)
      : confirmation.trim().toLowerCase() === user.email;
    if (!confirmed) {
      throw new BadRequestException({
        statusCode: 400,
        message: 'Datos no válidos',
        issues: [
          {
            path: 'confirmation',
            message: user.passwordHash
              ? 'La contraseña no es correcta'
              : 'Escribe tu correo tal como aparece arriba',
          },
        ],
      });
    }

    const keys = await this.storageKeys(userId);
    await this.users.delete(userId);
    for (const key of keys) {
      try {
        await this.storage.delete(key);
      } catch (error) {
        this.logger.error(`No se pudo borrar ${key} de la cuenta eliminada: ${String(error)}`);
      }
    }
    // Y lo que no apuntan las tablas: ficheros de trabajos a medias o fallidos y temporales.
    try {
      await this.storage.deleteUserFiles(userId);
    } catch (error) {
      this.logger.error(`No se pudo borrar el directorio de la cuenta eliminada: ${String(error)}`);
    }
    this.logger.log(`Cuenta ${userId} eliminada con ${keys.length} ficheros`);
    await this.mail.send({ to: user.email, ...accountDeletedMail() });
  }

  /** Claves de todos los ficheros del usuario en el almacén. */
  private async storageKeys(userId: string): Promise<string[]> {
    const manager = this.dataSource.manager;
    const documents = await manager.find(Document, {
      where: { userId },
      select: { id: true, originalKey: true, pdfKey: true },
    });
    const files = await manager
      .createQueryBuilder(PackageFile, 'file')
      .innerJoin('file.package', 'pkg')
      .where('pkg.userId = :userId', { userId })
      .select(['file.packageId', 'file.index', 'file.storageKey'])
      .getMany();
    const keys = [
      ...documents.flatMap((document) => [document.originalKey, document.pdfKey ?? []].flat()),
      ...files.map((file) => file.storageKey),
    ];
    return [...new Set(keys)];
  }
}
