import type { JwtService } from '@nestjs/jwt'
import type { TipoUsuario } from '../src/database/enums'

/**
 * Usuários em memória no lugar da tabela `usuario`, para os testes de rota.
 * O `JwtAuthGuard` consulta o usuário a cada requisição; aqui, cada cookie
 * criado por `cookieDe` passa a ter um usuário ativo com o papel pedido.
 */
const usuarios = new Map<string, { id: string; email: string; nome: string; tipoUsuario: TipoUsuario; ativo: boolean }>()

/** Use como `{ provide: UsersService, useValue: usuariosDaSessao }`. */
export const usuariosDaSessao = {
  findActiveById: async (id: string) => usuarios.get(id) ?? null,
}

/** Cookie de sessão de um usuário ativo com o papel informado. */
export function cookieDe(jwt: JwtService, role: TipoUsuario, id = `u-${role}`): string {
  usuarios.set(id, { id, email: 'a@x.com', nome: 'Nome', tipoUsuario: role, ativo: true })
  return `access_token=${jwt.sign({ sub: id, email: 'a@x.com', name: 'Nome', role })}`
}
