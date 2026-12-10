import { BusinessError } from '../../../shared/errors/business-error';

// No hay ninguna sugerencia del gemelo con ese id: 404
// (TWIN_SUGGESTION_NOT_FOUND)
export class TwinSuggestionNotFoundError extends BusinessError {
  constructor(readonly suggestionId: string) {
    super(
      'TWIN_SUGGESTION_NOT_FOUND',
      'not_found',
      'There is no twin suggestion with id ' + suggestionId,
    );
  }
}

// Ya se aceptó, se descartó o caducó: no se puede decidir otra vez. 409
// (TWIN_SUGGESTION_NOT_PENDING)
export class TwinSuggestionNotPendingError extends BusinessError {
  constructor(readonly suggestionId: string) {
    super(
      'TWIN_SUGGESTION_NOT_PENDING',
      'conflict',
      'The twin suggestion ' + suggestionId + ' is no longer pending',
    );
  }
}
