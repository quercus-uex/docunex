import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Análisis del contenido de los documentos (tipo, nombre y fecha propuestos, nº de la Seguridad
 * Social y DNI leídos), la huella para reconocer otras versiones y cuándo los revisó el usuario. Los
 * documentos existentes se analizan al arrancar.
 */
export class DocumentAnalysis1792845116137 implements MigrationInterface {
  name = 'DocumentAnalysis1792845116137';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "documents" ADD "analysis" jsonb`);
    await queryRunner.query(`ALTER TABLE "documents" ADD "fingerprint" character(64)`);
    await queryRunner.query(`ALTER TABLE "documents" ADD "reviewed_at" TIMESTAMP WITH TIME ZONE`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "documents" DROP COLUMN "reviewed_at"`);
    await queryRunner.query(`ALTER TABLE "documents" DROP COLUMN "fingerprint"`);
    await queryRunner.query(`ALTER TABLE "documents" DROP COLUMN "analysis"`);
  }
}
