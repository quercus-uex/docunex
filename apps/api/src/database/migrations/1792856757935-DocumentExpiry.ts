import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Caducidad de los documentos de identidad y de residencia, confirmada por el usuario. Los existentes
 * se vuelven a analizar al arrancar para proponerla.
 */
export class DocumentExpiry1792856757935 implements MigrationInterface {
  name = 'DocumentExpiry1792856757935';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "documents" ADD "expires_at" date`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "documents" DROP COLUMN "expires_at"`);
  }
}
