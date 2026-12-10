import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import type { AccessTokenPayload } from '../../../shared/auth/access-token-payload';
import { CurrentUser } from '../../../shared/auth/current-user.decorator';
import { Profiles } from '../../../shared/auth/profiles.decorator';
import { ApiErrorResponses } from '../../../shared/http/api-error-responses.decorator';
import { uuidParam } from '../../../shared/http/validation';
import {
  ApiPaginatedResponse,
  setPaginationHeaders,
} from '../../../shared/pagination/paginated';
import {
  ListTwinSuggestionsQueryDto,
  toTwinSuggestionResource,
  TwinSuggestionResource,
} from './twin-suggestion.resource';
import { TwinSuggestionsService } from './twin-suggestions.service';

const ADMIN_ERRORS = {
  [HttpStatus.UNAUTHORIZED]: ['INVALID_ACCESS_TOKEN', 'ACCESS_TOKEN_EXPIRED'],
  [HttpStatus.FORBIDDEN]: ['PROFILE_REQUIRED'],
};
const DECIDE_ERRORS = {
  ...ADMIN_ERRORS,
  [HttpStatus.BAD_REQUEST]: ['VALIDATION_FAILED'],
  [HttpStatus.NOT_FOUND]: ['TWIN_SUGGESTION_NOT_FOUND'],
  [HttpStatus.CONFLICT]: ['TWIN_SUGGESTION_NOT_PENDING'],
};

// Sugerencias del gemelo para el panel (persona en el bucle). Solo
// administradores; salen de la simulación diaria, que es sintética
@ApiTags('digital-twin')
@ApiBearerAuth()
@Profiles('admin')
@Controller('admin/twin-suggestions')
export class TwinSuggestionsController {
  constructor(private readonly suggestions: TwinSuggestionsService) {}

  @Get()
  @ApiOperation({
    summary: 'List the twin suggestions',
    description:
      'The most recent first; filter by status. They come from the daily simulation (synthetic).',
  })
  @ApiPaginatedResponse(TwinSuggestionResource)
  @ApiErrorResponses({
    ...ADMIN_ERRORS,
    [HttpStatus.BAD_REQUEST]: ['VALIDATION_FAILED'],
  })
  async list(
    @Query() query: ListTwinSuggestionsQueryDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<TwinSuggestionResource[]> {
    const page = await this.suggestions.list(query, query.status);
    setPaginationHeaders(response, page);
    return page.items.map(toTwinSuggestionResource);
  }

  @Post(':id/accept')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Accept a twin suggestion',
    description:
      'Applies the proposed value as if the admin changed it in Settings (a real setting of the app, or one of the daily simulation) and records the event.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: TwinSuggestionResource })
  @ApiErrorResponses(DECIDE_ERRORS)
  async accept(
    @Param('id', uuidParam('id')) id: string,
    @CurrentUser() admin: AccessTokenPayload,
  ): Promise<TwinSuggestionResource> {
    return toTwinSuggestionResource(
      await this.suggestions.accept(id, admin.sub),
    );
  }

  @Post(':id/dismiss')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Dismiss a twin suggestion',
    description: 'Nothing changes; the decision is recorded.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: TwinSuggestionResource })
  @ApiErrorResponses(DECIDE_ERRORS)
  async dismiss(
    @Param('id', uuidParam('id')) id: string,
    @CurrentUser() admin: AccessTokenPayload,
  ): Promise<TwinSuggestionResource> {
    return toTwinSuggestionResource(
      await this.suggestions.dismiss(id, admin.sub),
    );
  }
}
