<?php

namespace AnyE2E\Laravel\Tests;

use AnyE2E\Laravel\Tests\Fixtures\BenefitController;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Route;

class SymlinkRootTest extends TestCase
{
    private static string $link;

    /** Points the repository root at a symlink to the package directory. */
    protected function defineEnvironment($app)
    {
        self::$link = sys_get_temp_dir().'/anye2e-link-'.getmypid();
        if (! file_exists(self::$link)) {
            symlink(dirname(__DIR__), self::$link);
        }
        $app['config']->set('anye2e.root', self::$link);
    }

    /** Registers one controller route. */
    protected function defineRoutes($router)
    {
        Route::get('/benefits', [BenefitController::class, 'index'])->name('benefits.index');
    }

    public function test_files_stay_relative_when_the_root_is_a_symlink()
    {
        Artisan::call('anye2e:routes');
        $route = collect(json_decode(Artisan::output(), true))->firstWhere('name', 'benefits.index');

        $this->assertSame('tests/Fixtures/BenefitController.php', $route['file']);
    }
}
