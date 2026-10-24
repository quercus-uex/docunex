import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Las solicitudes pasan a ser trámites de varios tipos (solicitud PCI, formalización del contrato):
 * se renombran las tablas conservando los datos, los documentos de requisitos pasan a un hueco
 * (`slot`) y cada expediente puede tener varios ficheros. Además, el perfil gana los datos de los
 * impresos de contratación y los familiares.
 */
export class Procedures1792579312356 implements MigrationInterface {
  name = 'Procedures1792579312356';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Trámites.
    await queryRunner.query(`ALTER TABLE "applications" RENAME TO "procedures"`);
    await queryRunner.query(`ALTER TABLE "procedures" RENAME COLUMN "application_date" TO "date"`);
    await queryRunner.query(
      `ALTER TABLE "procedures" ADD "kind" character varying(32) NOT NULL DEFAULT 'pci_application'`,
    );
    await queryRunner.query(`ALTER TABLE "procedures" ALTER COLUMN "kind" DROP DEFAULT`);
    await queryRunner.query(`ALTER TABLE "procedures" ADD "deadline" date`);
    await queryRunner.query(`ALTER TABLE "procedures" ADD "data" jsonb NOT NULL DEFAULT '{}'`);
    await queryRunner.query(
      `UPDATE "procedures" SET "deadline" = "positions"."deadline" FROM "positions" WHERE "positions"."id" = "procedures"."position_id"`,
    );

    await queryRunner.query(`ALTER TABLE "application_merits" RENAME TO "procedure_merits"`);
    await queryRunner.query(
      `ALTER TABLE "procedure_merits" RENAME COLUMN "application_id" TO "procedure_id"`,
    );

    await queryRunner.query(
      `ALTER TABLE "application_requirement_documents" RENAME TO "procedure_documents"`,
    );
    await queryRunner.query(
      `ALTER TABLE "procedure_documents" RENAME COLUMN "application_id" TO "procedure_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "procedure_documents" ADD "slot" character varying(32) NOT NULL DEFAULT 'requirements'`,
    );
    await queryRunner.query(`ALTER TABLE "procedure_documents" ALTER COLUMN "slot" DROP DEFAULT`);
    await queryRunner.query(
      `ALTER TABLE "procedure_documents" DROP CONSTRAINT "PK_c324ca1218b60b6740f92ab4c10"`,
    );
    await queryRunner.query(
      `ALTER TABLE "procedure_documents" ADD CONSTRAINT "PK_fd94bb0471c092ec03b17ff74ce" PRIMARY KEY ("procedure_id", "slot", "document_id")`,
    );

    await queryRunner.query(
      `ALTER TABLE "registry_entries" RENAME COLUMN "application_id" TO "procedure_id"`,
    );

    // Expedientes con varios ficheros.
    await queryRunner.query(
      `ALTER TABLE "packages" RENAME COLUMN "application_id" TO "procedure_id"`,
    );
    await queryRunner.query(
      `CREATE TABLE "package_files" ("package_id" uuid NOT NULL, "index" smallint NOT NULL, "filename" character varying(255) NOT NULL, "role" character varying(16) NOT NULL, "storage_key" character varying(500) NOT NULL, "size" integer NOT NULL, "page_count" integer NOT NULL, CONSTRAINT "PK_e5622066487285df8580ee4d7ae" PRIMARY KEY ("package_id", "index"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "package_files" ADD CONSTRAINT "FK_4526d452f10a1779cd26fbb8062" FOREIGN KEY ("package_id") REFERENCES "packages"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    // El PDF único de cada solicitud ya generada, con el nombre con el que se descargaba.
    await queryRunner.query(
      `INSERT INTO "package_files" ("package_id", "index", "filename", "role", "storage_key", "size", "page_count")
       SELECT "packages"."id", 0,
         'Solicitud ' || "positions"."code" || COALESCE(' - ' || NULLIF(CONCAT_WS(', ', "packages"."snapshot"->'profile'->>'lastNames', "packages"."snapshot"->'profile'->>'firstName'), ''), '') || '.pdf',
         'main', "packages"."storage_key", "packages"."size", "packages"."page_count"
       FROM "packages"
       JOIN "procedures" ON "procedures"."id" = "packages"."procedure_id"
       JOIN "positions" ON "positions"."id" = "procedures"."position_id"
       WHERE "packages"."storage_key" IS NOT NULL AND "packages"."size" IS NOT NULL AND "packages"."page_count" IS NOT NULL`,
    );
    await queryRunner.query(`ALTER TABLE "packages" DROP COLUMN "storage_key"`);
    // Las instantáneas guardadas son de solicitudes PCI; `applicationDate` pasa a `date`.
    await queryRunner.query(
      `UPDATE "packages" SET "snapshot" = ("snapshot" - 'applicationDate') || jsonb_build_object('kind', 'pci_application', 'date', "snapshot"->'applicationDate') WHERE "snapshot" IS NOT NULL`,
    );

    // Índices y restricciones con los nombres que da TypeORM a las tablas y columnas nuevas.
    await queryRunner.query(
      `ALTER INDEX "IDX_7c2aa0c9f1f741c22f8507b01a" RENAME TO "IDX_23007b0efe8f64582b4e9bdcdc"`,
    );
    await queryRunner.query(
      `ALTER INDEX "IDX_ca52141023fcd808ecd3d209a5" RENAME TO "IDX_47a594df2327c725bf43398403"`,
    );
    await queryRunner.query(
      `ALTER INDEX "IDX_a77ce18ddf0a25f70e1bbaf50e" RENAME TO "IDX_b7ac9ca16252582efac7f4ceba"`,
    );
    await queryRunner.query(
      `ALTER INDEX "IDX_9e7594d5b474d9cbebba15c1ae" RENAME TO "IDX_6a70d45565b08f2da6273ffbab"`,
    );
    await queryRunner.query(
      `ALTER INDEX "IDX_d50e3eb557c28a4692e5ce3415" RENAME TO "IDX_b5c2d09874b7aa0550262a24d3"`,
    );
    await queryRunner.query(
      `ALTER INDEX "IDX_3b1e43f353f0a7ff1d8e70ffe4" RENAME TO "IDX_772fd49dbc92be5097f9fa8e46"`,
    );
    await queryRunner.query(
      `ALTER TABLE "procedure_documents" RENAME CONSTRAINT "FK_71e8918152ff26ae12f0ca8a613" TO "FK_be73b597acf0f9d8ff0cadcf82a"`,
    );
    await queryRunner.query(
      `ALTER TABLE "procedure_documents" RENAME CONSTRAINT "FK_7c2aa0c9f1f741c22f8507b01a6" TO "FK_23007b0efe8f64582b4e9bdcdc6"`,
    );
    await queryRunner.query(
      `ALTER TABLE "procedure_merits" RENAME CONSTRAINT "FK_8d5cd0b13657eb231e933c7e467" TO "FK_ddf54b5fd2882a71d2e771710b8"`,
    );
    await queryRunner.query(
      `ALTER TABLE "procedure_merits" RENAME CONSTRAINT "FK_ca52141023fcd808ecd3d209a53" TO "FK_47a594df2327c725bf433984035"`,
    );
    await queryRunner.query(
      `ALTER TABLE "registry_entries" RENAME CONSTRAINT "FK_a77ce18ddf0a25f70e1bbaf50e9" TO "FK_b7ac9ca16252582efac7f4ceba4"`,
    );
    await queryRunner.query(
      `ALTER TABLE "procedures" RENAME CONSTRAINT "FK_9e7594d5b474d9cbebba15c1ae7" TO "FK_6a70d45565b08f2da6273ffbab8"`,
    );
    await queryRunner.query(
      `ALTER TABLE "procedures" RENAME CONSTRAINT "FK_d50e3eb557c28a4692e5ce3415f" TO "FK_b5c2d09874b7aa0550262a24d3f"`,
    );
    await queryRunner.query(
      `ALTER TABLE "packages" RENAME CONSTRAINT "FK_3b1e43f353f0a7ff1d8e70ffe47" TO "FK_772fd49dbc92be5097f9fa8e46c"`,
    );
    await queryRunner.query(
      `ALTER TABLE "packages" RENAME CONSTRAINT "UQ_f6e8eed931a67452e38a1839573" TO "UQ_aa64a096491b50bd7341060ea90"`,
    );
    await queryRunner.query(
      `ALTER TABLE "procedures" RENAME CONSTRAINT "PK_938c0a27255637bde919591888f" TO "PK_e7775bab78f27b4c47580b6cb4b"`,
    );
    await queryRunner.query(
      `ALTER TABLE "procedure_merits" RENAME CONSTRAINT "PK_ff4a7fce9cea96fc5f9310357e8" TO "PK_f0c590672657fe6061e8a5bb295"`,
    );

    // Perfil: datos de los impresos de contratación.
    for (const column of [
      `"landline" character varying(20)`,
      `"nationality" character varying(100)`,
      `"citizenship" character varying(16)`,
      `"passport" character varying(30)`,
      `"id_issue_place" character varying(100)`,
      `"id_issue_date" date`,
      `"birth_place" character varying(100)`,
      `"birth_province" character varying(100)`,
      `"marital_status" character varying(16)`,
      `"degree_university" character varying(255)`,
      `"social_security_regime" character varying(16)`,
      `"social_security_number" character varying(30)`,
      `"iban" character varying(34)`,
      `"bank_name" character varying(150)`,
      `"bank_branch_address" character varying(255)`,
      `"bank_branch_city" character varying(100)`,
      `"bank_branch_province" character varying(100)`,
      `"bank_branch_postal_code" character varying(5)`,
      `"tax" jsonb`,
    ]) {
      await queryRunner.query(`ALTER TABLE "profiles" ADD ${column}`);
    }
    await queryRunner.query(
      `CREATE TABLE "family_members" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "user_id" uuid NOT NULL, "last_names" character varying(150) NOT NULL, "first_name" character varying(100) NOT NULL, "relationship" character varying(16) NOT NULL, "birth_date" date, "dependent" boolean NOT NULL DEFAULT false, "lives_with_you" boolean NOT NULL DEFAULT false, "disability" character varying(16) NOT NULL DEFAULT 'none', "reduced_mobility" boolean NOT NULL DEFAULT false, "adoption_date" date, "exclusive_custody" boolean NOT NULL DEFAULT false, "cohabiting_descendants" smallint, "position" integer NOT NULL, CONSTRAINT "PK_186da7c7fcbf23775fdd888a747" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_081fe336d41be74c68b81e8b6d" ON "family_members" ("user_id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "family_members" ADD CONSTRAINT "FK_081fe336d41be74c68b81e8b6d7" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );

    // Documentos: cómo se verifican como originales electrónicos (se rellena al arrancar la API).
    await queryRunner.query(`ALTER TABLE "documents" ADD "authenticity" character varying(16)`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "documents" DROP COLUMN "authenticity"`);
    await queryRunner.query(`DROP TABLE "family_members"`);
    for (const column of [
      'tax',
      'bank_branch_postal_code',
      'bank_branch_province',
      'bank_branch_city',
      'bank_branch_address',
      'bank_name',
      'iban',
      'social_security_number',
      'social_security_regime',
      'degree_university',
      'marital_status',
      'birth_province',
      'birth_place',
      'id_issue_date',
      'id_issue_place',
      'passport',
      'citizenship',
      'nationality',
      'landline',
    ]) {
      await queryRunner.query(`ALTER TABLE "profiles" DROP COLUMN "${column}"`);
    }

    await queryRunner.query(
      `ALTER INDEX "IDX_23007b0efe8f64582b4e9bdcdc" RENAME TO "IDX_7c2aa0c9f1f741c22f8507b01a"`,
    );
    await queryRunner.query(
      `ALTER INDEX "IDX_47a594df2327c725bf43398403" RENAME TO "IDX_ca52141023fcd808ecd3d209a5"`,
    );
    await queryRunner.query(
      `ALTER INDEX "IDX_b7ac9ca16252582efac7f4ceba" RENAME TO "IDX_a77ce18ddf0a25f70e1bbaf50e"`,
    );
    await queryRunner.query(
      `ALTER INDEX "IDX_6a70d45565b08f2da6273ffbab" RENAME TO "IDX_9e7594d5b474d9cbebba15c1ae"`,
    );
    await queryRunner.query(
      `ALTER INDEX "IDX_b5c2d09874b7aa0550262a24d3" RENAME TO "IDX_d50e3eb557c28a4692e5ce3415"`,
    );
    await queryRunner.query(
      `ALTER INDEX "IDX_772fd49dbc92be5097f9fa8e46" RENAME TO "IDX_3b1e43f353f0a7ff1d8e70ffe4"`,
    );
    await queryRunner.query(
      `ALTER TABLE "procedure_documents" RENAME CONSTRAINT "FK_be73b597acf0f9d8ff0cadcf82a" TO "FK_71e8918152ff26ae12f0ca8a613"`,
    );
    await queryRunner.query(
      `ALTER TABLE "procedure_documents" RENAME CONSTRAINT "FK_23007b0efe8f64582b4e9bdcdc6" TO "FK_7c2aa0c9f1f741c22f8507b01a6"`,
    );
    await queryRunner.query(
      `ALTER TABLE "procedure_merits" RENAME CONSTRAINT "FK_ddf54b5fd2882a71d2e771710b8" TO "FK_8d5cd0b13657eb231e933c7e467"`,
    );
    await queryRunner.query(
      `ALTER TABLE "procedure_merits" RENAME CONSTRAINT "FK_47a594df2327c725bf433984035" TO "FK_ca52141023fcd808ecd3d209a53"`,
    );
    await queryRunner.query(
      `ALTER TABLE "registry_entries" RENAME CONSTRAINT "FK_b7ac9ca16252582efac7f4ceba4" TO "FK_a77ce18ddf0a25f70e1bbaf50e9"`,
    );
    await queryRunner.query(
      `ALTER TABLE "procedures" RENAME CONSTRAINT "FK_6a70d45565b08f2da6273ffbab8" TO "FK_9e7594d5b474d9cbebba15c1ae7"`,
    );
    await queryRunner.query(
      `ALTER TABLE "procedures" RENAME CONSTRAINT "FK_b5c2d09874b7aa0550262a24d3f" TO "FK_d50e3eb557c28a4692e5ce3415f"`,
    );
    await queryRunner.query(
      `ALTER TABLE "packages" RENAME CONSTRAINT "FK_772fd49dbc92be5097f9fa8e46c" TO "FK_3b1e43f353f0a7ff1d8e70ffe47"`,
    );
    await queryRunner.query(
      `ALTER TABLE "packages" RENAME CONSTRAINT "UQ_aa64a096491b50bd7341060ea90" TO "UQ_f6e8eed931a67452e38a1839573"`,
    );
    await queryRunner.query(
      `ALTER TABLE "procedures" RENAME CONSTRAINT "PK_e7775bab78f27b4c47580b6cb4b" TO "PK_938c0a27255637bde919591888f"`,
    );
    await queryRunner.query(
      `ALTER TABLE "procedure_merits" RENAME CONSTRAINT "PK_f0c590672657fe6061e8a5bb295" TO "PK_ff4a7fce9cea96fc5f9310357e8"`,
    );

    // Solo se puede volver atrás con solicitudes PCI de un único fichero.
    await queryRunner.query(
      `UPDATE "packages" SET "snapshot" = ("snapshot" - 'kind' - 'date') || jsonb_build_object('applicationDate', "snapshot"->'date') WHERE "snapshot" IS NOT NULL`,
    );
    await queryRunner.query(`ALTER TABLE "packages" ADD "storage_key" character varying(500)`);
    await queryRunner.query(
      `UPDATE "packages" SET "storage_key" = "package_files"."storage_key" FROM "package_files" WHERE "package_files"."package_id" = "packages"."id" AND "package_files"."index" = 0`,
    );
    await queryRunner.query(`DROP TABLE "package_files"`);
    await queryRunner.query(
      `ALTER TABLE "packages" RENAME COLUMN "procedure_id" TO "application_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "registry_entries" RENAME COLUMN "procedure_id" TO "application_id"`,
    );

    await queryRunner.query(`DELETE FROM "procedure_documents" WHERE "slot" <> 'requirements'`);
    await queryRunner.query(
      `ALTER TABLE "procedure_documents" DROP CONSTRAINT "PK_fd94bb0471c092ec03b17ff74ce"`,
    );
    await queryRunner.query(`ALTER TABLE "procedure_documents" DROP COLUMN "slot"`);
    await queryRunner.query(
      `ALTER TABLE "procedure_documents" RENAME COLUMN "procedure_id" TO "application_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "procedure_documents" ADD CONSTRAINT "PK_c324ca1218b60b6740f92ab4c10" PRIMARY KEY ("application_id", "document_id")`,
    );
    await queryRunner.query(
      `ALTER TABLE "procedure_documents" RENAME TO "application_requirement_documents"`,
    );
    await queryRunner.query(
      `ALTER TABLE "procedure_merits" RENAME COLUMN "procedure_id" TO "application_id"`,
    );
    await queryRunner.query(`ALTER TABLE "procedure_merits" RENAME TO "application_merits"`);

    await queryRunner.query(`DELETE FROM "procedures" WHERE "kind" <> 'pci_application'`);
    await queryRunner.query(`ALTER TABLE "procedures" DROP COLUMN "data"`);
    await queryRunner.query(`ALTER TABLE "procedures" DROP COLUMN "deadline"`);
    await queryRunner.query(`ALTER TABLE "procedures" DROP COLUMN "kind"`);
    await queryRunner.query(`ALTER TABLE "procedures" RENAME COLUMN "date" TO "application_date"`);
    await queryRunner.query(`ALTER TABLE "procedures" RENAME TO "applications"`);
  }
}
