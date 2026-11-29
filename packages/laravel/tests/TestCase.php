<?php

namespace AnyE2E\Laravel\Tests;

use AnyE2E\Laravel\AnyE2EServiceProvider;
use Orchestra\Testbench\TestCase as Orchestra;

abstract class TestCase extends Orchestra
{
    /** Registers the AnyE2E service provider in the test application. */
    protected function getPackageProviders($app)
    {
        return [AnyE2EServiceProvider::class];
    }

    /** Points the repository root at the package so route files resolve relative to it. */
    protected function defineEnvironment($app)
    {
        $app['config']->set('anye2e.root', dirname(__DIR__));
    }
}
