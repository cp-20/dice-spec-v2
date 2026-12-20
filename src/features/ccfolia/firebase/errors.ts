export class CcfoliaCharacterConflictError extends Error {
  constructor() {
    super('The CCFOLIA character was updated in another session');
    this.name = 'CcfoliaCharacterConflictError';
  }
}

export class CcfoliaCharacterNotFoundError extends Error {
  constructor() {
    super('The CCFOLIA character no longer exists');
    this.name = 'CcfoliaCharacterNotFoundError';
  }
}

export class CcfoliaCharacterLimitError extends Error {
  constructor() {
    super('The free CCFOLIA character save limit was reached');
    this.name = 'CcfoliaCharacterLimitError';
  }
}
