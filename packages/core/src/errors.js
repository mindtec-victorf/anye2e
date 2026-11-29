'use strict';

/** Base error that carries the CLI exit code for its failure class. */
class AnyE2EError extends Error {
  constructor(message, exitCode) {
    super(message);
    this.name = new.target.name;
    this.exitCode = exitCode;
  }
}

/** Error raised by an invalid or missing configuration. */
class ConfigError extends AnyE2EError {
  constructor(message) { super(message, 2); }
}

/** Error raised when a required tool or adapter is unavailable. */
class DependencyError extends AnyE2EError {
  constructor(message) { super(message, 3); }
}

/** Error raised when the target host is outside the allowlist. */
class GuardError extends AnyE2EError {
  constructor(message) { super(message, 4); }
}

/** Error raised when a profile session cannot be prepared. */
class AuthError extends AnyE2EError {
  constructor(message, details = {}) {
    super(message, 1);
    Object.assign(this, details);
  }
}

module.exports = { AnyE2EError, ConfigError, DependencyError, GuardError, AuthError };
