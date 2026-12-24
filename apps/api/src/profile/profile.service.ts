import { EMPTY_TAX_DATA, type ProfileData, type ProfileDto } from '@docunex/shared';
import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Document } from '../documents/document.entity.js';
import { DegreeVerification } from './degree-verification.entity.js';
import { FamilyMember } from './family-member.entity.js';
import { Profile } from './profile.entity.js';

@Injectable()
export class ProfileService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Profile) private readonly profiles: Repository<Profile>,
    @InjectRepository(DegreeVerification)
    private readonly verifications: Repository<DegreeVerification>,
    @InjectRepository(FamilyMember) private readonly familyMembers: Repository<FamilyMember>,
    @InjectRepository(Document) private readonly documents: Repository<Document>,
  ) {}

  async get(userId: string): Promise<ProfileDto> {
    const [profile, verifications, familyMembers] = await Promise.all([
      this.profiles.findOneBy({ userId }),
      this.verifications.find({ where: { userId }, order: { position: 'ASC' } }),
      this.familyMembers.find({ where: { userId }, order: { position: 'ASC' } }),
    ]);
    return toProfileDto(profile, verifications, familyMembers);
  }

  /** Sustituye el perfil completo, incluidas las listas de verificaciones de títulos y familiares. */
  async update(userId: string, input: ProfileData): Promise<ProfileDto> {
    const { degreeVerifications, familyMembers, ...fields } = input;
    if (
      fields.idDocumentId &&
      !(await this.documents.existsBy({ id: fields.idDocumentId, userId }))
    ) {
      throw new BadRequestException('La copia del DNI debe ser uno de tus documentos');
    }

    await this.dataSource.transaction(async (manager) => {
      const profiles = manager.getRepository(Profile);
      const profile = (await profiles.findOneBy({ userId })) ?? profiles.create({ userId });
      await profiles.save(Object.assign(profile, fields));

      await manager.delete(DegreeVerification, { userId });
      if (degreeVerifications.length > 0) {
        await manager.insert(
          DegreeVerification,
          degreeVerifications.map((verification, position) => ({
            userId,
            ...verification,
            position,
          })),
        );
      }
      await manager.delete(FamilyMember, { userId });
      if (familyMembers.length > 0) {
        await manager.insert(
          FamilyMember,
          familyMembers.map((member, position) => ({ userId, ...member, position })),
        );
      }
    });
    return this.get(userId);
  }
}

function toProfileDto(
  profile: Profile | null,
  verifications: DegreeVerification[],
  familyMembers: FamilyMember[],
): ProfileDto {
  return {
    lastNames: profile?.lastNames ?? null,
    firstName: profile?.firstName ?? null,
    dni: profile?.dni ?? null,
    birthDate: profile?.birthDate ?? null,
    address: profile?.address ?? null,
    postalCode: profile?.postalCode ?? null,
    city: profile?.city ?? null,
    province: profile?.province ?? null,
    email: profile?.email ?? null,
    phone: profile?.phone ?? null,
    degree: profile?.degree ?? null,
    department: profile?.department ?? null,
    idDocumentId: profile?.idDocumentId ?? null,
    landline: profile?.landline ?? null,
    nationality: profile?.nationality ?? null,
    citizenship: profile?.citizenship ?? null,
    passport: profile?.passport ?? null,
    idIssuePlace: profile?.idIssuePlace ?? null,
    idIssueDate: profile?.idIssueDate ?? null,
    birthPlace: profile?.birthPlace ?? null,
    birthProvince: profile?.birthProvince ?? null,
    maritalStatus: profile?.maritalStatus ?? null,
    degreeUniversity: profile?.degreeUniversity ?? null,
    socialSecurityRegime: profile?.socialSecurityRegime ?? null,
    socialSecurityNumber: profile?.socialSecurityNumber ?? null,
    iban: profile?.iban ?? null,
    bankName: profile?.bankName ?? null,
    bankBranchAddress: profile?.bankBranchAddress ?? null,
    bankBranchCity: profile?.bankBranchCity ?? null,
    bankBranchProvince: profile?.bankBranchProvince ?? null,
    bankBranchPostalCode: profile?.bankBranchPostalCode ?? null,
    // Los perfiles anteriores a los datos fiscales no los tienen.
    tax: { ...EMPTY_TAX_DATA, ...profile?.tax },
    degreeVerifications: verifications.map(({ id, degreeName, code }) => ({
      id,
      degreeName,
      code,
    })),
    familyMembers: familyMembers.map((member) => ({
      id: member.id,
      lastNames: member.lastNames,
      firstName: member.firstName,
      relationship: member.relationship,
      birthDate: member.birthDate,
      dependent: member.dependent,
      livesWithYou: member.livesWithYou,
      disability: member.disability,
      reducedMobility: member.reducedMobility,
      adoptionDate: member.adoptionDate,
      exclusiveCustody: member.exclusiveCustody,
      cohabitingDescendants: member.cohabitingDescendants,
    })),
    updatedAt: profile?.updatedAt.toISOString() ?? null,
  };
}
