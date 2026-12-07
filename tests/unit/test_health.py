from run import create_app


def test_health_endpoint(tmp_path):
    client = create_app({'DATABASE_URL': f'sqlite:///{tmp_path}/health.db'}).test_client()
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json["status"] == "ok"
