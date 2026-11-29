<?php

namespace AnyE2E\Laravel\Tests;

use Illuminate\Support\Facades\Artisan;

class ProductionTest extends TestCase
{
    /** Runs the application as production with a token configured. */
    protected function defineEnvironment($app)
    {
        parent::defineEnvironment($app);
        $app['env'] = 'production';
        $app['config']->set('anye2e.token', 'secret');
    }

    public function test_routes_absent_in_production()
    {
        $this->postJson('/_anye2e/factory', ['model' => 'Benefit'], ['X-AnyE2E-Token' => 'secret'])->assertStatus(404);
        $this->postJson('/_anye2e/login', [], ['X-AnyE2E-Token' => 'secret'])->assertStatus(404);
    }

    public function test_no_server_timing_in_production()
    {
        $this->get('/_missing')->assertHeaderMissing('Server-Timing');
    }

    public function test_prepare_refuses_in_production()
    {
        $this->assertSame(1, Artisan::call('anye2e:prepare'));
    }
}
