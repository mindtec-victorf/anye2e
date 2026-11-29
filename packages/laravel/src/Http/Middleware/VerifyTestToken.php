<?php

namespace AnyE2E\Laravel\Http\Middleware;

use Closure;
use Illuminate\Http\Request;

class VerifyTestToken
{
    /** Rejects requests whose X-AnyE2E-Token header does not match the configured token. */
    public function handle(Request $request, Closure $next)
    {
        $expected = (string) config('anye2e.token');
        $given = (string) $request->header('X-AnyE2E-Token', '');

        if ($expected === '' || ! hash_equals($expected, $given)) {
            return response()->json(['error' => 'invalid AnyE2E token'], 401);
        }

        return $next($request);
    }
}
