import { MigrationInterface, QueryRunner, TableIndex } from 'typeorm';

export class AddApplicationCountryLookupIndex1778000000000 implements MigrationInterface {
  name = 'AddApplicationCountryLookupIndex1778000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    const table = await queryRunner.getTable('applications');
    if (!table || table.indices.some(index => index.name === 'IDX_applications_user_destination_status')) return;
    await queryRunner.createIndex('applications', new TableIndex({
      name: 'IDX_applications_user_destination_status',
      columnNames: ['userId', 'destination', 'status']
    }));
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    const table = await queryRunner.getTable('applications');
    if (table?.indices.some(index => index.name === 'IDX_applications_user_destination_status')) {
      await queryRunner.dropIndex('applications', 'IDX_applications_user_destination_status');
    }
  }
}
