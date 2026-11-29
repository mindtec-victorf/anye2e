<?php

namespace AnyE2E\Laravel\Tests;

use AnyE2E\Laravel\Tests\Fixtures\BenefitController;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Route;

class RoutesCommandTest extends TestCase
{
    /** Registers named controller routes, a closure route and an unnamed route. */
    protected function defineRoutes($router)
    {
        Route::get('/benefits', [BenefitController::class, 'index'])->name('benefits.index');
        Route::get('/benefits/{id}/edit', [BenefitController::class, 'edit'])->name('benefits.edit');
        Route::get('/health', fn () => 'ok')->name('health');
        Route::post('/anonymous', [BenefitController::class, 'index']);
    }

    /** Runs the routes command and decodes its JSON output. */
    private function table(): array
    {
        Artisan::call('anye2e:routes');

        return json_decode(Artisan::output(), true);
    }

    public function test_lists_named_routes_with_controller_files()
    {
        $route = collect($this->table())->firstWhere('name', 'benefits.edit');

        $this->assertSame('/benefits/{id}/edit', $route['uri']);
        $this->assertSame(['GET'], $route['methods']);
        $this->assertSame('tests/Fixtures/BenefitController.php', $route['file']);
    }

    public function test_closure_routes_report_their_file()
    {
        $route = collect($this->table())->firstWhere('name', 'health');

        $this->assertSame('tests/RoutesCommandTest.php', $route['file']);
    }

    public function test_unnamed_routes_are_listed_with_null_name()
    {
        $route = collect($this->table())->firstWhere('uri', '/anonymous');

        $this->assertNull($route['name']);
        $this->assertSame(['POST'], $route['methods']);
    }

    public function test_excludes_anye2e_routes()
    {
        $uris = array_column($this->table(), 'uri');

        $this->assertEmpty(array_filter($uris, fn ($u) => str_starts_with($u, '/_anye2e')));
    }

    public function test_output_is_sorted_by_uri()
    {
        $uris = array_column($this->table(), 'uri');
        $sorted = $uris;
        sort($sorted);

        $this->assertSame($sorted, $uris);
    }
}
