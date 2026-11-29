<?php

namespace AnyE2E\Laravel;

use AnyE2E\Laravel\Console\PrepareCommand;
use AnyE2E\Laravel\Console\RoutesCommand;
use Illuminate\Support\ServiceProvider;

class AnyE2EServiceProvider extends ServiceProvider
{
    /** Merges the package configuration. */
    public function register()
    {
        $this->mergeConfigFrom(__DIR__.'/../config/anye2e.php', 'anye2e');
    }

    /** Registers the console commands and, in test environments with a token, the test routes and Server-Timing. */
    public function boot()
    {
        if ($this->app->runningInConsole()) {
            $this->commands([RoutesCommand::class, PrepareCommand::class]);
            $this->publishes([__DIR__.'/../config/anye2e.php' => config_path('anye2e.php')], 'anye2e-config');
        }
    }

    /** Tells whether the application runs in an environment where the test routes may exist. */
    public static function testEnvironment($app): bool
    {
        return $app->environment($app['config']->get('anye2e.enabled_environments', [])) && (string) $app['config']->get('anye2e.token') !== '';
    }
}
