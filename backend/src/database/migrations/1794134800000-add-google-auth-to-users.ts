import { MigrationInterface, QueryRunner, TableColumn, TableUnique } from 'typeorm'

export class AddGoogleAuthToUsers1794134800000 implements MigrationInterface {
  name = 'AddGoogleAuthToUsers1794134800000'

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.addColumns('users', [
      new TableColumn({
        name: 'google_id',
        type: 'varchar',
        length: '255',
        isNullable: true,
      }),
      new TableColumn({
        name: 'picture_url',
        type: 'varchar',
        length: '500',
        isNullable: true,
      }),
    ])
    await queryRunner.createUniqueConstraint(
      'users',
      new TableUnique({
        name: 'UQ_users_google_id',
        columnNames: ['google_id'],
      }),
    )
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropUniqueConstraint('users', 'UQ_users_google_id')
    await queryRunner.dropColumn('users', 'picture_url')
    await queryRunner.dropColumn('users', 'google_id')
  }
}
