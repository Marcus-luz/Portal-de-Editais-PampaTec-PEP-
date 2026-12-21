import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common'
import type { Request, Response } from 'express'
import { STATUS_CODES } from 'node:http'

/** Formato único de todas as respostas de erro da API. */
export interface ErrorResponseBody {
  statusCode: number
  message: string | string[]
  error: string
  path: string
  timestamp: string
}

const INTERNAL_ERROR_MESSAGE = 'Erro interno do servidor.'

/**
 * Captura qualquer exceção lançada durante uma requisição e responde no
 * formato `ErrorResponseBody`. Erros que não são `HttpException` viram 500
 * com mensagem genérica; o detalhe vai apenas para o log do servidor.
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name)

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp()
    const request = http.getRequest<Request>()
    const response = http.getResponse<Response>()

    const { statusCode, message, error } =
      exception instanceof HttpException
        ? this.fromHttpException(exception)
        : this.fromUnknownError(exception, request)

    const body: ErrorResponseBody = {
      statusCode,
      message,
      error,
      path: request.originalUrl,
      timestamp: new Date().toISOString(),
    }
    response.status(statusCode).json(body)
  }

  private fromHttpException(exception: HttpException) {
    const statusCode = exception.getStatus()
    const reason = STATUS_CODES[statusCode] ?? 'Error'
    const body = exception.getResponse()
    const fields: { message?: string | string[]; error?: string } =
      typeof body === 'string' ? { message: body } : body

    return {
      statusCode,
      message: fields.message ?? reason,
      error: fields.error ?? reason,
    }
  }

  private fromUnknownError(exception: unknown, request: Request) {
    this.logger.error(
      `${request.method} ${request.originalUrl}`,
      exception instanceof Error ? exception.stack : String(exception),
    )

    return {
      statusCode: 500,
      message: INTERNAL_ERROR_MESSAGE,
      error: STATUS_CODES[500] as string,
    }
  }
}
