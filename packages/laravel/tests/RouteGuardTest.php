<?php

namespace AnyE2E\Laravel\Tests;

use Illuminate\Support\Facades\Artisan;

class RouteGuardTest extends TestCase
{
    public function test_routes_absent_without_token()
    {
        $this->postJson('/_anye2e/factory', ['model' => 'Benefit'], ['X-AnyE2E-Token' => ''])->assertStatus(404);
    }
}
