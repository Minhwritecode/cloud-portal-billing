import os


def get_connection(cloud=None):
    """Return an OpenStack SDK connection in real mode."""
    if cloud is None and os.getenv("OPENSTACK_MODE", "mock").lower() == "mock":
        return None

    import openstack

    return openstack.connect(cloud=cloud or os.getenv("OPENSTACK_CLOUD", "portal"), api_timeout=30)
