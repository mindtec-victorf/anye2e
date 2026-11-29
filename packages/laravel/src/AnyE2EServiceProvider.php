<?php

namespace AnyE2E\Laravel;

use AnyE2E\Laravel\Console\PrepareCommand;
use AnyE2E\Laravel\Console\RoutesCommand;
use AnyE2E\Laravel\Http\Middleware\ServerTiming;
use AnyE2E\Laravel\Http\Middleware\VerifyTestToken;
use AnyE2E\Laravel\Http\TestDataController;
use Illuminate\Contracts\Http\Kernel;
use Illuminate\Cookie\Middleware\AddQueuedCookiesToResponse;
use Illuminate\Cookie\Middleware\EncryptCookies;
use Illuminate\Session\Middleware\StartSession;
use Illuminate\Support\Facades\Route;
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

        if (! self::testEnvironment($this->app)) {
            return;
        }

        $this->app->make(Kernel::class)->pushMiddleware(ServerTiming::class);
        Route::prefix('_anye2e')
            ->middleware([EncryptCookies::class, AddQueuedCookiesToResponse::class, StartSession::class, VerifyTestToken::class])
            ->group(function () {
                Route::post('factory', [TestDataController::class, 'factory']);
                Route::post('login', [TestDataController::class, 'login']);
            });
    }

    /** Tells whether the application runs in an environment where the test routes may exist. */
    public static function testEnvironment($app): bool
    {
        return $app->environment($app['config']->get('anye2e.enabled_environments', [])) && (string) $app['config']->get('anye2e.token') !== '';
    }
}
