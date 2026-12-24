import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Cuándo decidió el usuario la caducidad de un documento: hasta entonces, la leída en su texto sigue
 * avisando aunque haya editado otros datos. Los que ya tienen fecha la tienen decidida; en los
 * revisados sin fecha no se sabe si la dejó vacía a propósito (el formulario la enviaba siempre),
 * así que la leída vuelve a avisar hasta que el usuario la decida.
 */
export class DocumentExpiryReview1792859043526 implements MigrationInterface {
  name = 'DocumentExpiryReview1792859043526';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "documents" ADD "expiry_reviewed_at" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `UPDATE "documents" SET "expiry_reviewed_at" = COALESCE("reviewed_at", "updated_at") WHERE "expires_at" IS NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "documents" DROP COLUMN "expiry_reviewed_at"`);
  }
}
