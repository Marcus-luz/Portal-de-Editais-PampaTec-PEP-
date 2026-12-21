import { MigrationInterface, QueryRunner, Table } from 'typeorm'

export class CreateUsers1794131200000 implements MigrationInterface {
  name = 'CreateUsers1794131200000'

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.createTable(
      new Table({
        name: 'users',
        columns: [
          { name: 'id', type: 'uuid', isPrimary: true },
          {
            name: 'email',
            type: 'varchar',
            length: '255',
            isUnique: true,
          },
          { name: 'name', type: 'varchar', length: '120' },
          { name: 'password_hash', type: 'varchar', length: '255' },
          {
            name: 'is_active',
            type: 'boolean',
            default: true,
          },
          {
            name: 'created_at',
            type: 'timestamptz',
            default: 'CURRENT_TIMESTAMP',
          },
          {
            name: 'updated_at',
            type: 'timestamptz',
            default: 'CURRENT_TIMESTAMP',
          },
        ],
      }),
    )
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropTable('users')
  }
}
