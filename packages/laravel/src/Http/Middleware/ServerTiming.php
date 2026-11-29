<?php

namespace AnyE2E\Laravel\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ServerTiming
{
    private static bool $listening = false;

    private static int $queries = 0;

    private static float $queryMs = 0.0;

    /** Adds a Server-Timing header with the application time, the database time and the query count. */
    public function handle(Request $request, Closure $next)
    {
        if (! self::$listening) {
            DB::listen(function ($query) {
                self::$queries++;
                self::$queryMs += (float) $query->time;
            });
            self::$listening = true;
        }
        self::$queries = 0;
        self::$queryMs = 0.0;
        $start = microtime(true);

        $response = $next($request);

        $app = round((microtime(true) - $start) * 1000, 1);
        $response->headers->set('Server-Timing', sprintf('app;dur=%s, db;dur=%s;desc="queries=%d"', $app, round(self::$queryMs, 1), self::$queries));

        return $response;
    }
}
