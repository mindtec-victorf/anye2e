<?php

namespace AnyE2E\Laravel\Tests;

use AnyE2E\Laravel\Tests\Fixtures\Benefit;
use AnyE2E\Laravel\Tests\Fixtures\Note;
use AnyE2E\Laravel\Tests\Fixtures\User;

class TestDataTest extends DatabaseTestCase
{
    private array $token = ['X-AnyE2E-Token' => 'secret'];

    public function test_factory_requires_token()
    {
        $this->postJson('/_anye2e/factory', ['model' => 'Benefit'])->assertStatus(401);
        $this->postJson('/_anye2e/factory', ['model' => 'Benefit'], ['X-AnyE2E-Token' => 'wrong'])->assertStatus(401);
    }

    public function test_factory_uses_model_factory()
    {
        $res = $this->postJson('/_anye2e/factory', ['model' => 'Benefit', 'attributes' => ['name' => 'E2E_X']], $this->token);

        $res->assertStatus(201)->assertJsonPath('model', 'Benefit')->assertJsonPath('attributes.amount', 10);
        $this->assertSame('E2E_X', Benefit::findOrFail($res->json('id'))->name);
    }

    public function test_factory_falls_back_to_model_create_with_all_attributes()
    {
        $res = $this->postJson('/_anye2e/factory', ['model' => 'Note', 'attributes' => ['title' => 'E2E_N', 'secret' => 's']], $this->token);

        $res->assertStatus(201);
        $this->assertSame('s', Note::findOrFail($res->json('id'))->secret);
    }

    public function test_model_with_factory_trait_but_no_factory_class_falls_back()
    {
        $this->postJson('/_anye2e/factory', ['model' => 'Tag', 'attributes' => ['title' => 'E2E_T']], $this->token)->assertStatus(201);
    }

    public function test_factory_rejects_unknown_model()
    {
        $this->postJson('/_anye2e/factory', ['model' => 'Ghost'], $this->token)->assertStatus(422);
    }

    public function test_login_sets_session_for_created_user()
    {
        $res = $this->postJson('/_anye2e/login', ['user' => 'admin', 'attributes' => ['name' => 'Admin']], $this->token);

        $res->assertOk();
        $user = User::findOrFail($res->json('id'));
        $this->assertSame('Admin', $user->name);
        $this->assertAuthenticatedAs($user);
    }

    public function test_login_by_id_uses_existing_user()
    {
        $user = User::create(['name' => 'Existing']);

        $this->postJson('/_anye2e/login', ['user' => $user->id], $this->token)->assertOk()->assertJsonPath('id', $user->id);
        $this->assertAuthenticatedAs($user);
    }
}
