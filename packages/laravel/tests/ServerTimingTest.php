<?php

namespace AnyE2E\Laravel\Tests;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;

class ServerTimingTest extends DatabaseTestCase
{
    /** Registers a route that runs two queries. */
    protected function defineRoutes($router)
    {
        Route::get('/two-queries', function () {
            DB::select('select 1');
            DB::select('select 2');

            return 'ok';
        });
    }

    public function test_server_timing_reports_query_count()
    {
        $header = $this->get('/two-queries')->assertOk()->headers->get('Server-Timing');

        $this->assertMatchesRegularExpression('/^app;dur=[\d.]+, db;dur=[\d.]+;desc="queries=2"$/', $header);
    }
}
